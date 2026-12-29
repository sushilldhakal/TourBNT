//! Emails about bookings, payouts, enquiries and accounts. Sent over SMTP; skipped when no mail login is set.

use std::fmt::Write as _;

use chrono::{DateTime, Utc};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{
        Mailbox, MultiPart,
        header::{Header, HeaderName, HeaderValue},
    },
    transport::smtp::{
        authentication::Credentials,
        client::{Tls, TlsParameters},
    },
};
use serde_json::Value;

use crate::{
    app::{App, AppState},
    config::Smtp,
    db,
    http::{plain, text},
    reply::ApiError,
};

pub type Mailer = AsyncSmtpTransport<Tokio1Executor>;

pub fn mailer(settings: &Smtp) -> anyhow::Result<Mailer> {
    // The login is only ever sent encrypted, except to a mail catcher on this machine.
    let tls = if matches!(settings.host.as_str(), "127.0.0.1" | "localhost") {
        Tls::None
    } else {
        Tls::Required(TlsParameters::new(settings.host.clone())?)
    };
    Ok(Mailer::builder_dangerous(&settings.host)
        .port(settings.port)
        .tls(tls)
        .credentials(Credentials::new(
            settings.user.clone(),
            settings.password.clone(),
        ))
        .build())
}

#[derive(Default)]
pub struct Email {
    pub to: Vec<String>,
    pub subject: String,
    pub html: String,
    pub text: String,
    pub reply_to: Option<String>,
    /// The address that takes someone off the list with one click (RFC 8058).
    pub unsubscribe: Option<String>,
}

#[derive(Clone)]
struct ListUnsubscribe(String);

impl Header for ListUnsubscribe {
    fn name() -> HeaderName {
        HeaderName::new_from_ascii_str("List-Unsubscribe")
    }
    fn parse(text: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        Ok(Self(text.to_owned()))
    }
    fn display(&self) -> HeaderValue {
        HeaderValue::new(Self::name(), self.0.clone())
    }
}

#[derive(Clone)]
struct ListUnsubscribePost;

impl Header for ListUnsubscribePost {
    fn name() -> HeaderName {
        HeaderName::new_from_ascii_str("List-Unsubscribe-Post")
    }
    fn parse(_: &str) -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        Ok(Self)
    }
    fn display(&self) -> HeaderValue {
        HeaderValue::new(Self::name(), "List-Unsubscribe=One-Click".to_owned())
    }
}

/// Whether the mail server took it. A failure is logged and never stops the request it belongs to.
pub async fn send(app: &App, email: Email) -> bool {
    let (Some(mailer), Some(settings)) = (&app.mailer, &app.config.smtp) else {
        return false;
    };
    let to: Vec<Mailbox> = email
        .to
        .iter()
        .filter_map(|to| to.trim().parse().ok())
        .collect();
    if to.is_empty() {
        return false;
    }
    let build = || -> anyhow::Result<Message> {
        let from = Mailbox::new(Some("TourBNT".to_owned()), settings.from.parse()?);
        let mut message = Message::builder().from(from).subject(&email.subject);
        for address in to {
            message = message.to(address);
        }
        if let Some(reply_to) = email
            .reply_to
            .as_deref()
            .and_then(|address| address.parse().ok())
        {
            message = message.reply_to(reply_to);
        }
        if let Some(link) = &email.unsubscribe {
            message = message
                .header(ListUnsubscribe(format!("<{link}>")))
                .header(ListUnsubscribePost);
        }
        Ok(message.multipart(MultiPart::alternative_plain_html(
            email.text.clone(),
            email.html.clone(),
        ))?)
    };
    let sent = match build() {
        Ok(message) => mailer
            .send(message)
            .await
            .map(drop)
            .map_err(anyhow::Error::from),
        Err(error) => Err(error),
    };
    if let Err(error) = &sent {
        // Errors go to Sentry; a subject can hold someone's name, so it stays in the log here.
        tracing::warn!(subject = email.subject, "email not sent");
        tracing::error!(%error, "email not sent");
    }
    sent.is_ok()
}

/// Something people are told about by email.
#[derive(Clone, Copy, Debug)]
pub enum Notice {
    BookingCreated,
    BookingConfirmed,
    BookingCancelled,
    PaymentReceived,
    PayoutPaid,
    EnquiryCreated,
}

/// Sends the emails for `notice` after the reply. `id` is the booking, payout or conversation.
pub fn later(app: &AppState, notice: Notice, id: &str) {
    let (app, id) = (app.clone(), id.to_owned());
    tokio::spawn(async move {
        let emails = match notice {
            Notice::PayoutPaid => payout_paid(&app, &id).await,
            Notice::EnquiryCreated => enquiry_created(&app, &id).await,
            _ => about_booking(&app, notice, &id).await,
        };
        match emails {
            Ok(emails) => {
                for email in emails {
                    send(&app, email).await;
                }
            }
            Err(error) => tracing::error!(?error, ?notice, "email not written"),
        }
    });
}

// Layout

fn esc(text: &str) -> String {
    let mut safe = String::with_capacity(text.len());
    for letter in text.chars() {
        match letter {
            '&' => safe.push_str("&amp;"),
            '<' => safe.push_str("&lt;"),
            '>' => safe.push_str("&gt;"),
            '"' => safe.push_str("&quot;"),
            '\'' => safe.push_str("&#39;"),
            other => safe.push(other),
        }
    }
    safe
}

/// The text of a piece of HTML written here.
fn strip(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut rest = html;
    while let Some((before, tag)) = rest.split_once('<') {
        text.push_str(before);
        rest = tag.split_once('>').map_or("", |(_, after)| after);
    }
    text.push_str(rest);
    text.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
}

/// `intro`, `outro`, `footer` and the row values are HTML; everything else is plain text.
#[derive(Default)]
struct Layout<'a> {
    heading: &'a str,
    intro: String,
    rows: Vec<(&'a str, String)>,
    button: Option<(&'a str, String)>,
    outro: String,
    footer: Option<String>,
}

impl Layout<'_> {
    fn write(self, site: &str) -> Email {
        let rows: Vec<_> = self
            .rows
            .iter()
            .filter(|(_, value)| !value.is_empty())
            .collect();
        let heading = esc(self.heading);
        let mut html = format!(
            r#"<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>{heading}</title></head>
<body style="margin:0;padding:0;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" style="border-collapse:collapse;"><tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08);">
<tr><td style="padding:28px 30px;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);text-align:center;">
<div style="color:#ffffff;font-size:13px;letter-spacing:2px;text-transform:uppercase;opacity:.85;">TourBNT</div>
<h1 style="margin:8px 0 0;color:#ffffff;font-size:24px;line-height:1.3;">{heading}</h1></td></tr>
<tr><td style="padding:30px;">
<p style="margin:0 0 20px;color:#444444;font-size:16px;line-height:1.6;">{}</p>
"#,
            self.intro
        );
        let mut text = format!("{}\n\n{}\n", self.heading, strip(&self.intro));
        if !rows.is_empty() {
            html.push_str(r#"<table role="presentation" width="100%" style="border-collapse:collapse;margin:0 0 24px;border:1px solid #eeeeee;border-radius:6px;">"#);
            for (index, (label, value)) in rows.iter().enumerate() {
                let shade = if index % 2 == 1 { "#ffffff" } else { "#fafafa" };
                // Writing to a String can't fail.
                let _ = write!(
                    html,
                    r#"<tr style="background:{shade};"><td style="padding:10px 14px;color:#888888;font-size:14px;width:38%;vertical-align:top;">{}</td><td style="padding:10px 14px;color:#222222;font-size:14px;font-weight:600;">{value}</td></tr>"#,
                    esc(label)
                );
                let _ = write!(text, "\n{label}: {}", strip(value));
            }
            html.push_str("</table>");
            text.push('\n');
        }
        html.push('\n');
        if let Some((label, url)) = &self.button {
            let _ = write!(
                html,
                r#"<p style="margin:0 0 24px;text-align:center;"><a href="{}" style="display:inline-block;padding:13px 28px;background:#667eea;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;font-size:15px;">{}</a></p>"#,
                esc(url),
                esc(label)
            );
            let _ = write!(text, "\n{label}: {url}\n");
        }
        html.push('\n');
        if !self.outro.is_empty() {
            let _ = write!(
                html,
                r#"<p style="margin:0;color:#777777;font-size:14px;line-height:1.6;">{}</p>"#,
                self.outro
            );
            let _ = write!(text, "\n{}", strip(&self.outro));
        }
        let footer = self.footer.unwrap_or_else(|| {
            format!(
                "You are receiving this because of activity on your TourBNT account or a booking made with this email address.<br>\n{}",
                site_link(site)
            )
        });
        let _ = write!(
            html,
            r#"
</td></tr>
<tr><td style="padding:18px 30px;background:#fafafa;text-align:center;color:#999999;font-size:12px;line-height:1.6;">
{footer}
</td></tr></table></td></tr></table></body></html>"#
        );
        Email {
            html,
            text,
            ..Email::default()
        }
    }
}

fn site_link(site: &str) -> String {
    let name = site
        .trim_start_matches("https://")
        .trim_start_matches("http://");
    format!(
        r#"<a href="{}" style="color:#667eea;text-decoration:none;">{}</a>"#,
        esc(site),
        esc(name)
    )
}

/// `$1,234.50`, as `Intl.NumberFormat('en-US')` writes the currencies the site uses.
fn money(amount: f64, currency: &str) -> String {
    let currency = if currency.is_empty() { "USD" } else { currency };
    let sign = match currency {
        "USD" => "$",
        "EUR" => "€",
        "GBP" => "£",
        "AUD" => "A$",
        "CAD" => "CA$",
        "INR" => "₹",
        "JPY" => "¥",
        "CNY" => "CN¥",
        other => &format!("{other}\u{a0}"),
    };
    let decimals = if currency == "JPY" { 0 } else { 2 };
    let digits = format!("{:.decimals$}", amount.abs());
    let (whole, cents) = digits.split_at(digits.find('.').unwrap_or(digits.len()));
    let mut grouped = String::new();
    for (index, digit) in whole.chars().enumerate() {
        if index > 0 && (whole.len() - index) % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(digit);
    }
    let minus = if amount < 0.0 { "-" } else { "" };
    format!("{minus}{sign}{grouped}{cents}")
}

fn price(amount: &Value, currency: &Value) -> String {
    money(amount.as_f64().unwrap_or_default(), &text(currency))
}

/// `Monday, January 5, 2026`.
fn long_date(time: &Value) -> String {
    let time = DateTime::parse_from_rfc3339(&text(time)).map_or_else(|_| Utc::now(), Into::into);
    time.format("%A, %B %-d, %Y").to_string()
}

// Bookings

fn travellers(people: &Value) -> String {
    let kinds = [
        ("adults", "adult", "adults"),
        ("children", "child", "children"),
        ("infants", "infant", "infants"),
    ];
    let counts = kinds.iter().filter_map(|(field, one, many)| {
        let count = people[*field].as_f64().filter(|count| *count != 0.0)?;
        Some(format!("{count} {}", if count > 1.0 { many } else { one }))
    });
    counts.collect::<Vec<_>>().join(", ")
}

fn payment_terms(booking: &Value) -> String {
    let pricing = &booking["pricing"];
    let show = |field: &str| price(&pricing[field], &pricing["currency"]);
    match booking["paymentType"].as_str() {
        Some("pay_on_arrival") => format!("Pay on arrival — {}", show("totalPrice")),
        Some("deposit_percentage") => format!(
            "{}% deposit ({}) now, {} later",
            plain(&pricing["depositPercentage"]),
            show("amountDueNow"),
            show("amountDueLater")
        ),
        _ => format!("Full payment — {}", show("totalPrice")),
    }
}

async fn about_booking(app: &App, notice: Notice, id: &str) -> Result<Vec<Email>, ApiError> {
    let site = app.config.site_url.as_str();
    let query = sqlx::query(
        "select b.*, coalesce(t.title, b.tour_title) as tour_title from bookings b left join tours t on t.id = b.tour_id where b.id = $1",
    );
    let Some(b) = db::first(&app.db, query.bind(id)).await? else {
        return Ok(Vec::new());
    };
    let sellers: Vec<String> = sqlx::query_scalar(
        "select u.email from tour_authors a join users u on u.id = a.user_id where a.tour_id = $1",
    )
    .bind(text(&b["tourId"]))
    .fetch_all(&app.db)
    .await?;
    let field = |name: &str| esc(&text(&b[name]));
    let (tour, title, name) = (
        field("tourTitle"),
        text(&b["tourTitle"]),
        field("contactName"),
    );
    let (reference, traveller) = (text(&b["bookingReference"]), text(&b["contactEmail"]));
    let (paid, currency) = (
        b["paidAmount"].as_f64().unwrap_or_default(),
        text(&b["pricing"]["currency"]),
    );
    let details = || {
        vec![
            ("Booking reference", esc(&reference)),
            ("Tour", tour.clone()),
            ("Departure date", long_date(&b["departureDate"])),
            ("Travellers", travellers(&b["participants"])),
            (
                "Total price",
                price(&b["pricing"]["totalPrice"], &b["pricing"]["currency"]),
            ),
            ("Payment terms", payment_terms(&b)),
        ]
    };
    let page = format!("{site}/booking/confirmation/{id}");
    let to_traveller = |subject: String, layout: Layout| Email {
        to: vec![traveller.clone()],
        subject,
        ..layout.write(site)
    };
    let bookings_button = Some(("Open bookings", format!("{site}/dashboard/tours/bookings")));

    Ok(match notice {
        Notice::BookingCreated => {
            let mut rows = details();
            let unpaid = "Unpaid — you will get a receipt when payment is received";
            rows.push((
                "Payment status",
                if b["paymentStatus"] == "paid" {
                    "Paid"
                } else {
                    unpaid
                }
                .to_owned(),
            ));
            let note = field("specialRequests");
            let keep = "Keep your booking reference handy if you contact us.";
            let mut emails = vec![to_traveller(
                format!("Booking received: {title} ({reference})"),
                Layout {
                    heading: "Your booking request is in",
                    intro: format!(
                        "Hi {name}, thank you for booking <strong>{tour}</strong>. Your booking is now <strong>{}</strong> and we have let the tour operator know.",
                        field("status")
                    ),
                    rows,
                    button: Some(("View your booking", page)),
                    outro: if note.is_empty() {
                        keep.to_owned()
                    } else {
                        format!("Your note to the operator: “{note}”.<br>{keep}")
                    },
                    footer: None,
                },
            )];
            if !sellers.is_empty() {
                let mut rows = details();
                rows.extend([
                    ("Traveller", name.clone()),
                    ("Email", esc(&traveller)),
                    ("Phone", field("contactPhone")),
                    ("Special requests", note),
                ]);
                let layout = Layout {
                    heading: "You have a new booking",
                    intro: format!(
                        "A traveller just booked <strong>{tour}</strong>. Review it in your dashboard and confirm or follow up."
                    ),
                    rows,
                    button: bookings_button,
                    ..Layout::default()
                };
                let date = text(&b["departureDate"])
                    .chars()
                    .take(10)
                    .collect::<String>();
                emails.push(Email {
                    to: sellers,
                    subject: format!("New booking: {title} on {date} ({reference})"),
                    reply_to: Some(traveller.clone()),
                    ..layout.write(site)
                });
            }
            emails
        }
        Notice::BookingConfirmed => vec![to_traveller(
            format!("Confirmed: {title} ({reference})"),
            Layout {
                heading: "Your booking is confirmed",
                intro: format!(
                    "Good news, {name} — <strong>{tour}</strong> is confirmed for {}.",
                    long_date(&b["departureDate"])
                ),
                rows: details(),
                button: Some(("View booking and voucher", page)),
                outro: "Your voucher is available from the booking page. Have a wonderful trip!"
                    .to_owned(),
                footer: None,
            },
        )],
        Notice::BookingCancelled => {
            let reason = field("cancellationReason");
            let reason = if reason.is_empty() {
                reason
            } else {
                format!("Reason given: “{reason}”.")
            };
            let mistake =
                "If this was a mistake, please contact the operator or reply to this email.";
            let outro = if paid > 0.0 {
                let paid = money(paid, &currency);
                format!(
                    "You have paid {paid} on this booking; any refund follows the tour's cancellation policy and will be arranged separately.<br>{mistake}"
                )
            } else {
                mistake.to_owned()
            };
            let subject = format!("Cancelled: {title} ({reference})");
            let mut emails = vec![to_traveller(
                subject.clone(),
                Layout {
                    heading: "Your booking was cancelled",
                    intro: format!(
                        "Hi {name}, your booking for <strong>{tour}</strong> has been cancelled. {reason}"
                    ),
                    rows: details(),
                    button: Some(("Browse other tours", format!("{site}/tours"))),
                    outro,
                    footer: None,
                },
            )];
            if !sellers.is_empty() {
                let mut rows = details();
                rows.push(("Traveller", name.clone()));
                let date = long_date(&b["departureDate"]);
                let layout = Layout {
                    heading: "A booking was cancelled",
                    intro: format!(
                        "The booking for <strong>{tour}</strong> on {date} was cancelled. {reason}"
                    ),
                    rows,
                    button: bookings_button,
                    ..Layout::default()
                };
                emails.push(Email {
                    to: sellers,
                    subject,
                    ..layout.write(site)
                });
            }
            emails
        }
        Notice::PaymentReceived => {
            let left = b["pricing"]["totalPrice"].as_f64().unwrap_or_default() - paid;
            let left = if left > 0.0 {
                money(left, &currency)
            } else {
                "None — paid in full".to_owned()
            };
            vec![to_traveller(
                format!("Receipt: {title} ({reference})"),
                Layout {
                    heading: "Payment received",
                    intro: format!(
                        "Hi {name}, we have received your payment for <strong>{tour}</strong>. Thank you!"
                    ),
                    rows: vec![
                        ("Booking reference", esc(&reference)),
                        ("Amount paid", money(paid, &currency)),
                        ("Balance remaining", left),
                        ("Payment method", field("paymentMethod")),
                        ("Transaction ID", field("transactionId")),
                        ("Date", long_date(&Value::Null)),
                    ],
                    button: Some(("View booking", page)),
                    outro: "Keep this email as your receipt.".to_owned(),
                    footer: None,
                },
            )]
        }
        Notice::PayoutPaid | Notice::EnquiryCreated => Vec::new(),
    })
}

async fn payout_paid(app: &App, id: &str) -> Result<Vec<Email>, ApiError> {
    let site = app.config.site_url.as_str();
    let query = sqlx::query(
        "select p.*, u.name, u.email from payouts p join users u on u.id = p.seller_id where p.id = $1",
    );
    let Some(p) = db::first(&app.db, query.bind(id)).await? else {
        return Ok(Vec::new());
    };
    let (amount, bookings) = (
        price(&p["amount"], &p["currency"]),
        plain(&p["bookingCount"]),
    );
    let layout = Layout {
        heading: "Your payout is on its way",
        intro: format!(
            "Hi {}, we have sent your payout of <strong>{amount}</strong> covering {bookings} booking{}.",
            esc(&text(&p["name"])),
            if bookings == "1" { "" } else { "s" }
        ),
        rows: vec![
            ("Amount", amount.clone()),
            ("Bookings", bookings),
            ("Transfer reference", esc(&text(&p["reference"]))),
            ("Date", long_date(&p["paidAt"])),
        ],
        button: Some(("View statement", format!("{site}/dashboard/earnings/{id}"))),
        outro: "The statement lists every booking in this payout with the commission taken."
            .to_owned(),
        footer: None,
    };
    Ok(vec![Email {
        to: vec![text(&p["email"])],
        subject: format!("Payout sent: {amount}"),
        ..layout.write(site)
    }])
}

// Enquiries, the contact form and the newsletter

async fn enquiry_created(app: &App, id: &str) -> Result<Vec<Email>, ApiError> {
    let site = app.config.site_url.as_str();
    let query = sqlx::query(
        "select c.type, c.subject, c.tour_id, t.title, coalesce(u.name, c.guest_name, 'A visitor') as name, \
           coalesce(u.email, c.guest_email, '') as email, coalesce((select m.content from conversation_messages m \
             where m.conversation_id = c.id order by m.created_at limit 1), '') as message \
         from conversations c left join users u on u.id = c.from_user_id left join tours t on t.id = c.tour_id and c.type = 'enquiry' \
         where c.id = $1",
    );
    let Some(c) = db::first(&app.db, query.bind(id)).await? else {
        return Ok(Vec::new());
    };
    let [subject, name, sender, tour] =
        ["subject", "name", "email", "title"].map(|field| text(&c[field]));
    let is_enquiry = c["type"] == "enquiry";
    let tour_id = c["tourId"].as_str().filter(|id| !id.is_empty());

    let mut to: Vec<String> = Vec::new();
    if let Some(tour_id) = tour_id.filter(|_| is_enquiry) {
        let authors = "select u.email from tour_authors a join users u on u.id = a.user_id where a.tour_id = $1";
        to = sqlx::query_scalar(authors)
            .bind(tour_id)
            .fetch_all(&app.db)
            .await?;
    }
    // The contact form, or a tour without an author.
    if to.is_empty() {
        to.clone_from(&app.config.admin_emails);
    }
    if to.is_empty() {
        to = sqlx::query_scalar("select email from users where role = 'admin' limit 5")
            .fetch_all(&app.db)
            .await?;
    }
    let message: String = text(&c["message"]).chars().take(1500).collect();
    let alert = Layout {
        heading: if is_enquiry {
            "New tour enquiry"
        } else {
            "New message from the contact form"
        },
        intro: format!(
            r#"{} wrote:<br><br><span style="white-space:pre-wrap;">{}</span>"#,
            esc(&name),
            esc(&message)
        ),
        rows: vec![
            ("Subject", esc(&subject)),
            ("From", esc(&name)),
            ("Email", esc(&sender)),
            ("Tour", esc(&tour)),
        ],
        button: Some(("Read and reply", format!("{site}/dashboard/message"))),
        outro:
            "You can reply from your dashboard, or reply to this email to write to them directly."
                .to_owned(),
        footer: None,
    };
    let about = if tour.is_empty() { &subject } else { &tour };
    let mut emails = vec![Email {
        to,
        subject: if is_enquiry {
            format!("Enquiry: {about}")
        } else {
            format!("Contact form: {subject}")
        },
        reply_to: Some(sender.clone()).filter(|sender| !sender.is_empty()),
        ..alert.write(site)
    }];
    if !sender.is_empty() {
        let about = if tour.is_empty() {
            String::new()
        } else {
            format!(" about <strong>{}</strong>", esc(&tour))
        };
        let next = if is_enquiry {
            "The tour operator has been notified and will reply soon."
        } else {
            "Our team will reply as soon as we can."
        };
        let received = Layout {
            heading: "We got your message",
            intro: format!(
                "Hi {}, thanks for getting in touch{about}. {next}",
                esc(&name)
            ),
            rows: vec![("Your subject", esc(&subject))],
            button: Some(match tour_id {
                Some(tour_id) => ("Back to the tour", format!("{site}/tours/{tour_id}")),
                None => ("Explore tours", format!("{site}/tours")),
            }),
            ..Layout::default()
        };
        emails.push(Email {
            to: vec![sender],
            subject: "We received your message".to_owned(),
            ..received.write(site)
        });
    }
    Ok(emails)
}

/// A guest has no inbox on the site, so an answer to their message goes out by email.
pub fn answer_guest(app: &AppState, id: &str, answer: &str) {
    let (app, id, answer) = (app.clone(), id.to_owned(), answer.to_owned());
    tokio::spawn(async move {
        match guest_answer(&app, &id, &answer).await {
            Ok(Some(email)) => {
                send(&app, email).await;
            }
            Ok(None) => {}
            Err(error) => tracing::error!(?error, "answer to a guest not written"),
        }
    });
}

async fn guest_answer(app: &App, id: &str, answer: &str) -> Result<Option<Email>, ApiError> {
    let site = app.config.site_url.as_str();
    let query = sqlx::query(
        "select subject, tour_id, coalesce(guest_name, 'there') as name, guest_email as email from conversations \
         where id = $1 and from_user_id is null and guest_email <> ''",
    );
    let Some(c) = db::first(&app.db, query.bind(id)).await? else {
        return Ok(None);
    };
    let subject = text(&c["subject"]);
    let layout = Layout {
        heading: "You have an answer",
        intro: format!(
            r#"Hi {}, here is the answer to your message:<br><br><span style="white-space:pre-wrap;">{}</span>"#,
            esc(&text(&c["name"])),
            esc(answer)
        ),
        rows: vec![("Your subject", esc(&subject))],
        button: Some(match c["tourId"].as_str() {
            Some(tour_id) => ("Back to the tour", format!("{site}/tours/{tour_id}")),
            None => ("Write to us again", format!("{site}/contact")),
        }),
        outro:
            "Answers to this email are not read. To write back, send a new message on our website."
                .to_owned(),
        footer: None,
    };
    Ok(Some(Email {
        to: vec![text(&c["email"])],
        subject: format!("Re: {subject}"),
        ..layout.write(site)
    }))
}

/// `body` is plain text; an empty line starts a new paragraph.
pub fn newsletter(
    site: &str,
    to: &str,
    subject: &str,
    body: &str,
    unsubscribe_token: &str,
) -> Email {
    let paragraphs = body
        .split("\n\n")
        .map(str::trim)
        .filter(|paragraph| !paragraph.is_empty());
    let intro = paragraphs.map(|paragraph| {
        format!(
            r#"<span style="display:block;margin-bottom:14px;white-space:pre-wrap;">{}</span>"#,
            esc(paragraph)
        )
    });
    let token: String = form_urlencoded::byte_serialize(unsubscribe_token.as_bytes()).collect();
    let page = format!("{site}/unsubscribe?token={token}");
    let layout = Layout {
        heading: subject,
        intro: intro.collect(),
        footer: Some(format!(
            r#"You are receiving this because you subscribed to the TourBNT newsletter.<br><a href="{}" style="color:#667eea;text-decoration:none;">Unsubscribe</a> · {}"#,
            esc(&page),
            site_link(site)
        )),
        ..Layout::default()
    };
    let mut email = layout.write(site);
    email.text.push_str(&format!("\n\nUnsubscribe: {page}"));
    Email {
        to: vec![to.to_owned()],
        subject: subject.to_owned(),
        unsubscribe: Some(format!(
            "{site}/api/v1/subscribers/unsubscribe?token={token}"
        )),
        ..email
    }
}

// Accounts

/// The link that proves someone owns their email address.
pub async fn verify_address(app: &App, to: &str, name: &str, token: &str) -> bool {
    let url = format!("{}/auth/login?token={token}", app.config.site_url);
    let templates = (
        include_str!("email/welcome.html"),
        include_str!("email/welcome.txt"),
    );
    account(
        app,
        to,
        name,
        "Welcome to TourBNT - Verify Your Email",
        &url,
        templates,
    )
    .await
}

pub async fn reset_password(app: &App, to: &str, name: &str, token: &str) -> bool {
    let url = format!("{}/auth/login?forgottoken={token}", app.config.site_url);
    let templates = (
        include_str!("email/reset.html"),
        include_str!("email/reset.txt"),
    );
    account(
        app,
        to,
        name,
        "Reset Your Password - TourBNT",
        &url,
        templates,
    )
    .await
}

async fn account(
    app: &App,
    to: &str,
    name: &str,
    subject: &str,
    url: &str,
    (html, plain): (&str, &str),
) -> bool {
    let year = Utc::now().format("%Y").to_string();
    // The name goes in last, so nothing typed into it is taken for a placeholder.
    let fill = |template: &str, name: &str| {
        template
            .replace("{{year}}", &year)
            .replace("{{url}}", url)
            .replace("{{name}}", name)
    };
    let email = Email {
        to: vec![to.to_owned()],
        subject: subject.to_owned(),
        html: fill(html, &esc(name)),
        text: fill(plain, name),
        ..Email::default()
    };
    send(app, email).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typed_text_cannot_add_html() {
        let layout = Layout {
            heading: "<b>",
            intro: esc("<script>\"x\"</script>"),
            ..Layout::default()
        };
        let email = layout.write("https://tourbnt.com");
        assert!(!email.html.contains("<script>") && !email.html.contains("<b>"));
        assert!(email.text.contains("<script>\"x\"</script>"));
    }

    #[test]
    fn money_is_grouped() {
        assert_eq!(money(1_234_567.5, "USD"), "$1,234,567.50");
        assert_eq!(money(100.0, ""), "$100.00");
        assert_eq!(money(-1500.0, "JPY"), "-¥1,500");
        assert_eq!(money(12.0, "NPR"), "NPR\u{a0}12.00");
    }
}
