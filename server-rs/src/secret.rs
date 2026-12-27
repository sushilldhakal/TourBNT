//! API keys that sellers save, encrypted in the database. Same format as `server/src/utils/encryption.ts`:
//! `<iv as hex>:<AES-256-CBC as base64>`.

use aes::Aes256;
use base64::{Engine, prelude::BASE64_STANDARD};
use cbc::cipher::{BlockModeDecrypt, BlockModeEncrypt, KeyIvInit, block_padding::Pkcs7};

use crate::storage::{hex, random};

/// The key's bytes, cut or filled with zeros to 32.
fn key(secret: &str) -> [u8; 32] {
    let mut key = [0; 32];
    for (to, from) in key.iter_mut().zip(secret.bytes()) {
        *to = from;
    }
    key
}

pub fn encrypt(text: &str, secret: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    let iv = random::<16>();
    let cipher = cbc::Encryptor::<Aes256>::new(&key(secret).into(), &iv.into());
    format!(
        "{}:{}",
        hex(&iv),
        BASE64_STANDARD.encode(cipher.encrypt_padded_vec::<Pkcs7>(text.as_bytes()))
    )
}

/// Text that isn't in the encrypted format, or doesn't open with this key, comes back as it is.
pub fn decrypt(text: &str, secret: &str) -> String {
    open(text, secret).unwrap_or_else(|| text.to_owned())
}

fn open(text: &str, secret: &str) -> Option<String> {
    let (iv, data) = text.split_once(':')?;
    if iv.len() != 32 || !iv.is_ascii() {
        return None;
    }
    let mut bytes = [0; 16];
    for (index, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&iv[index * 2..index * 2 + 2], 16).ok()?;
    }
    let cipher = cbc::Decryptor::<Aes256>::new(&key(secret).into(), &bytes.into());
    let opened = cipher
        .decrypt_padded_vec::<Pkcs7>(&BASE64_STANDARD.decode(data).ok()?)
        .ok()?;
    String::from_utf8(opened).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_goes_in_comes_out() {
        assert_eq!(decrypt(&encrypt("sk-test", "secret"), "secret"), "sk-test");
        assert_eq!(decrypt("sk-plain", "secret"), "sk-plain");
        assert_ne!(decrypt(&encrypt("sk-test", "secret"), "other"), "sk-test");
    }
}
