'use client';

import { useState, type ReactNode } from 'react';
import { Clock, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { Button } from '@/components/ui/button';
import { createConversation } from '@/lib/api/conversations';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/hooks/useAuth';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';

export default function ContactPage() {
    const { user } = useAuth();
    const isLoggedIn = !!user?.id;

    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        subject: '',
        message: '',
    });
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Prefill from the signed-in account (adjusted while rendering, once per account).
    const [prefilledFor, setPrefilledFor] = useState<string | null>(null);
    if (isLoggedIn && user.id && prefilledFor !== user.id) {
        setPrefilledFor(user.id);
        setFormData((prev) => ({
            ...prev,
            name: user.name ?? prev.name,
            email: user.email ?? prev.email,
            phone: user.phone ?? prev.phone,
        }));
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        try {
            const phone = (isLoggedIn ? user.phone : formData.phone) || formData.phone;
            const message = [formData.message, phone ? `Phone: ${phone}` : '']
                .filter(Boolean)
                .join('\n\n');

            const payload: Parameters<typeof createConversation>[0] = {
                type: 'contact',
                subject: formData.subject || 'General Inquiry',
                message,
            };

            if (!isLoggedIn) {
                payload.guestName = formData.name;
                payload.guestEmail = formData.email;
            }

            await createConversation(payload);

            toast({
                title: 'Message sent',
                description: isLoggedIn
                    ? "We've received your message. We'll reply in your enquiries page as soon as possible."
                    : `We've received your message. Our team will get back to you at ${formData.email}.`,
            });
            setFormData({
                name: '',
                email: '',
                phone: '',
                subject: '',
                message: '',
            });
        } catch (err: unknown) {
            const msg = (err as { message?: string })?.message ?? 'Failed to send message';
            toast({ variant: 'destructive', title: 'Error', description: msg });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        setFormData({
            ...formData,
            [e.target.name]: e.target.value,
        });
    };

    return (
        <>
            <PageBanner title="Contact Us" subtitle="Have questions? We'd love to hear from you." crumbs={[{ label: 'Contact Us' }]} />
            <PageBody>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:gap-8">
                    {/* On a phone the form comes first, then the details */}
                    <div className="order-last space-y-6 lg:order-first lg:col-span-1">
                        <section className="rounded-xl border bg-secondary/60 p-6">
                            <h2 className="mb-5 text-lg font-bold">Get in Touch</h2>
                            <ul className="space-y-5">
                                <ContactLine icon={Phone} label="Phone"><a href="tel:+61433926079" className="hover:text-primary hover:underline">+61 433 926 079</a></ContactLine>
                                <ContactLine icon={Mail} label="Email"><a href="mailto:info@TourBNT.com" className="break-all hover:text-primary hover:underline">info@TourBNT.com</a></ContactLine>
                                <ContactLine icon={MapPin} label="Address">123 Travel Street<br />Sydney, NSW 2000<br />Australia</ContactLine>
                            </ul>
                        </section>

                        <section className="rounded-xl border bg-secondary/60 p-6">
                            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><Clock className="h-5 w-5 text-primary" aria-hidden="true" />Business Hours</h2>
                            <dl className="divide-y">
                                {[['Monday - Friday', '8:00 - 18:00'], ['Saturday', '9:00 - 15:00'], ['Sunday', 'Closed']].map(([day, hours]) => (
                                    <div key={day} className="flex justify-between py-2.5">
                                        <dt className="text-muted-foreground">{day}</dt>
                                        <dd className="font-semibold">{hours}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    </div>

                    {/* Contact Form */}
                    <div className="lg:col-span-2">
                        <div className="rounded-xl border bg-card p-5 sm:p-8">
                            <h2 className="mb-6 text-2xl font-bold">Send us a Message</h2>
                            <form onSubmit={handleSubmit} className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {!isLoggedIn ? (
                                        <>
                                            <div>
                                                <label htmlFor="name" className="block text-sm font-medium mb-2">
                                                    Full Name *
                                                </label>
                                                <input
                                                    type="text"
                                                    id="name"
                                                    name="name"
                                                    required={!isLoggedIn}
                                                    value={formData.name}
                                                    onChange={handleChange}
                                                    className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                    placeholder="John Doe"
                                                />
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="email"
                                                    className="block text-sm font-medium mb-2"
                                                >
                                                    Email Address *
                                                </label>
                                                <input
                                                    type="email"
                                                    id="email"
                                                    name="email"
                                                    required={!isLoggedIn}
                                                    value={formData.email}
                                                    onChange={handleChange}
                                                    className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                    placeholder="john@example.com"
                                                />
                                            </div>
                                        </>
                                    ) : (
                                        <div className="md:col-span-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-sm">
                                            <p className="font-medium text-foreground">
                                                We&apos;ll use your profile details for this message.
                                            </p>
                                            <p className="text-muted-foreground mt-1">
                                                {user.name && <span className="mr-2">{user.name}</span>}
                                                {user.email && (
                                                    <span className="mr-2">
                                                        · <span className="font-medium">{user.email}</span>
                                                    </span>
                                                )}
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label htmlFor="phone" className="block text-sm font-medium mb-2">
                                            Phone Number
                                        </label>
                                        <input
                                            type="tel"
                                            id="phone"
                                            name="phone"
                                            value={formData.phone}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            placeholder="+61 123 456 789"
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="subject" className="block text-sm font-medium mb-2">
                                            Subject *
                                        </label>
                                        <select
                                            id="subject"
                                            name="subject"
                                            required
                                            value={formData.subject}
                                            onChange={handleChange}
                                            className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <option value="">Select a subject</option>
                                            <option value="General Inquiry">General Inquiry</option>
                                            <option value="Booking Question">Booking Question</option>
                                            <option value="Customer Support">Customer Support</option>
                                            <option value="Feedback">Feedback</option>
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label htmlFor="message" className="block text-sm font-medium mb-2">
                                        Message *
                                    </label>
                                    <textarea
                                        id="message"
                                        name="message"
                                        required
                                        rows={6}
                                        value={formData.message}
                                        onChange={handleChange}
                                        className="min-h-11 w-full rounded-lg border border-input bg-background px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                                        placeholder="Tell us how we can help you..."
                                    />
                                </div>

                                <TurnstileWidget />

                                <Button type="submit" size="lg" disabled={isSubmitting} className="h-12 w-full text-base font-semibold">
                                    {isSubmitting ? 'Sending...' : 'Send Message'}
                                </Button>
                            </form>
                        </div>
                    </div>
                </div>
            </PageBody>
        </>
    );
}

function ContactLine({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
    return (
        <li className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Icon className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{label}</p>
                <div className="font-semibold">{children}</div>
            </div>
        </li>
    );
}
