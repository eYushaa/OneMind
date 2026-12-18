//! OS credential-vault storage. Secrets never enter SQLite, settings, events,
//! logs, or frontend provider objects. The frontend can only write, replace,
//! test, or delete a secret through a narrowly-scoped command.

use crate::error::{AppError, Result};

pub trait SecretStore: Send + Sync {
    fn set(&self, namespace: &str, key: &str, value: &str) -> Result<()>;
    fn get(&self, namespace: &str, key: &str) -> Result<Option<String>>;
    fn delete(&self, namespace: &str, key: &str) -> Result<()>;
    fn is_available(&self) -> bool;
}

#[derive(Debug, Clone)]
pub struct KeyringSecretStore {
    service: String,
}

impl KeyringSecretStore {
    pub fn new(identifier: &str) -> Self {
        Self {
            service: format!("{identifier}.credentials"),
        }
    }

    fn entry(&self, namespace: &str, key: &str) -> Result<keyring::Entry> {
        if namespace.is_empty() || key.is_empty() {
            return Err(AppError::invalid("credential namespace and key are required"));
        }
        keyring::Entry::new(&self.service, &format!("{namespace}/{key}"))
            .map_err(|error| AppError::CredentialStore(error.to_string()))
    }
}

impl SecretStore for KeyringSecretStore {
    fn set(&self, namespace: &str, key: &str, value: &str) -> Result<()> {
        if value.is_empty() {
            return Err(AppError::invalid("a credential cannot be empty"));
        }
        self.entry(namespace, key)?
            .set_password(value)
            .map_err(|error| AppError::CredentialStore(error.to_string()))
    }

    fn get(&self, namespace: &str, key: &str) -> Result<Option<String>> {
        match self.entry(namespace, key)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(AppError::CredentialStore(error.to_string())),
        }
    }

    fn delete(&self, namespace: &str, key: &str) -> Result<()> {
        match self.entry(namespace, key)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(AppError::CredentialStore(error.to_string())),
        }
    }

    fn is_available(&self) -> bool {
        // Constructing an entry is infallible on supported targets. Actual OS
        // access is checked by set/get and reported as a typed error.
        true
    }
}

/// Kept for tests and embedders that explicitly have no OS vault. There is no
/// plaintext fallback: callers receive `credential_store` and must reconfigure.
pub struct UnavailableSecretStore;

impl SecretStore for UnavailableSecretStore {
    fn set(&self, _namespace: &str, _key: &str, _value: &str) -> Result<()> {
        Err(AppError::CredentialStore(
            "no OS credential vault is available; OneMind does not store API keys in plaintext"
                .into(),
        ))
    }

    fn get(&self, _namespace: &str, _key: &str) -> Result<Option<String>> {
        Err(AppError::CredentialStore(
            "no OS credential vault is available".into(),
        ))
    }

    fn delete(&self, _namespace: &str, _key: &str) -> Result<()> {
        Ok(())
    }

    fn is_available(&self) -> bool {
        false
    }
}
