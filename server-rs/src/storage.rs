//! Files in Cloudflare R2, through its S3 interface.

use std::time::Duration;

use axum::http::{Method, StatusCode};
use chrono::Utc;
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};

use crate::{app::App, config::R2, http::Upload, reply::ApiError};

/// A saved file. `url` is where visitors load it from.
#[derive(Debug)]
pub struct Stored {
    pub key: String,
    pub url: String,
}

/// Saves an upload in `folder` under a new random name.
pub async fn save(app: &App, folder: &str, file: &Upload) -> Result<Stored, ApiError> {
    let ending = file.ending();
    let ending = if ending.is_empty() {
        ending
    } else {
        format!(".{ending}")
    };
    let name = format!(
        "{}_{}{ending}",
        Utc::now().timestamp_millis(),
        hex(&random::<8>())
    );
    let key = format!("{}/{name}", folder.trim_matches('/'));
    call(app, Method::PUT, &key, Some(file)).await?;
    Ok(Stored {
        url: format!("{}/{key}", app.config.r2.public_url),
        key,
    })
}

pub async fn remove(app: &App, keys: &[String]) -> Result<(), ApiError> {
    for key in keys {
        call(app, Method::DELETE, key, None).await?;
    }
    Ok(())
}

async fn call(app: &App, method: Method, key: &str, file: Option<&Upload>) -> Result<(), ApiError> {
    let failed = || {
        ApiError::status(
            StatusCode::INTERNAL_SERVER_ERROR,
            "File storage did not answer. Please try again.",
        )
    };
    let settings = &app.config.r2;
    let body = file.map(|file| file.bytes.clone()).unwrap_or_default();
    let path = format!("/{}/{}", settings.bucket, encode(key));
    let time = Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    let hash = hex(&Sha256::digest(&body));
    let host = settings
        .endpoint
        .split_once("://")
        .map_or("", |(_, host)| host)
        .trim_end_matches('/');
    let request = app
        .web
        .request(
            method.clone(),
            format!("{}{path}", settings.endpoint.trim_end_matches('/')),
        )
        .timeout(Duration::from_secs(60))
        .header("x-amz-date", &time)
        .header("x-amz-content-sha256", &hash)
        .header(
            "authorization",
            signature(settings, method.as_str(), host, &path, &time, &hash),
        );
    let request = match file {
        Some(file) => request.header("content-type", &file.mime).body(body),
        None => request,
    };
    let answer = request
        .send()
        .await
        .and_then(reqwest::Response::error_for_status);
    answer.map(drop).map_err(|error| {
        tracing::error!(%error, "file storage call failed");
        failed()
    })
}

/// AWS Signature Version 4.
fn signature(
    settings: &R2,
    method: &str,
    host: &str,
    path: &str,
    time: &str,
    hash: &str,
) -> String {
    let names = "host;x-amz-content-sha256;x-amz-date";
    let request = format!(
        "{method}\n{path}\n\nhost:{host}\nx-amz-content-sha256:{hash}\nx-amz-date:{time}\n\n{names}\n{hash}"
    );
    let day = &time[..8];
    let scope = format!("{day}/{}/s3/aws4_request", settings.region);
    let text = format!(
        "AWS4-HMAC-SHA256\n{time}\n{scope}\n{}",
        hex(&Sha256::digest(request))
    );
    let first = format!("AWS4{}", settings.secret_key).into_bytes();
    let key = [day, &settings.region, "s3", "aws4_request"]
        .iter()
        .fold(first, |key, part| hmac_sha256(&key, part.as_bytes()));
    let signature = hex(&hmac_sha256(&key, text.as_bytes()));
    format!(
        "AWS4-HMAC-SHA256 Credential={}/{scope}, SignedHeaders={names}, Signature={signature}",
        settings.access_key
    )
}

pub fn hmac_sha256(key: &[u8], text: &[u8]) -> Vec<u8> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("HMAC takes keys of any length");
    mac.update(text);
    mac.finalize().into_bytes().to_vec()
}

/// Percent-encodes a key, slashes excepted.
fn encode(key: &str) -> String {
    let mut text = String::with_capacity(key.len());
    for byte in key.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~/".contains(&byte) {
            text.push(char::from(byte));
        } else {
            text.push_str(&format!("%{byte:02X}"));
        }
    }
    text
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the system has random numbers");
    bytes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_matches_rfc_4231() {
        assert_eq!(
            hex(&hmac_sha256(b"Jefe", b"what do ya want for nothing?")),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn odd_names_are_encoded() {
        assert_eq!(encode("a b/ü.png"), "a%20b/%C3%BC.png");
    }
}
