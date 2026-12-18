//! Error type shared across the OneMind backend.
//!
//! Command handlers return [`Result`], which Tauri serializes to the frontend as
//! a typed `{ kind, message }` object. The frontend's `invokeCommand` helper
//! parses this shape, so error variants should stay stable.

use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("i/o error: {0}")]
    Io(#[from] std::io::Error),

    #[error("serialization error: {0}")]
    Serde(#[from] serde_json::Error),

    #[error("not found: {0}")]
    NotFound(String),

    #[error("invalid input: {0}")]
    Invalid(String),

    #[error("conflict: {0}")]
    Conflict(String),

    #[error("not implemented in this phase: {0}")]
    NotImplemented(String),

    #[error("provider is unavailable: {0}")]
    Unavailable(String),

    #[error("provider authentication failed: {0}")]
    Authentication(String),

    #[error("provider rate limit: {0}")]
    RateLimited(String),

    #[error("operation timed out: {0}")]
    Timeout(String),

    #[error("operation cancelled: {0}")]
    Cancelled(String),

    #[error("permission denied: {0}")]
    PermissionDenied(String),

    #[error("secure credential storage is unavailable: {0}")]
    CredentialStore(String),

    #[error("internal error: {0}")]
    Internal(String),
}

impl AppError {
    /// Stable machine-readable discriminant used by the frontend.
    pub fn kind(&self) -> &'static str {
        match self {
            AppError::Database(_) => "database",
            AppError::Io(_) => "io",
            AppError::Serde(_) => "serialization",
            AppError::NotFound(_) => "not_found",
            AppError::Invalid(_) => "invalid_input",
            AppError::Conflict(_) => "conflict",
            AppError::NotImplemented(_) => "not_implemented",
            AppError::Unavailable(_) => "unavailable",
            AppError::Authentication(_) => "authentication",
            AppError::RateLimited(_) => "rate_limited",
            AppError::Timeout(_) => "timeout",
            AppError::Cancelled(_) => "cancelled",
            AppError::PermissionDenied(_) => "permission_denied",
            AppError::CredentialStore(_) => "credential_store",
            AppError::Internal(_) => "internal",
        }
    }

    pub fn invalid(msg: impl Into<String>) -> Self {
        AppError::Invalid(msg.into())
    }

    pub fn not_found(msg: impl Into<String>) -> Self {
        AppError::NotFound(msg.into())
    }

    pub fn internal(msg: impl Into<String>) -> Self {
        AppError::Internal(msg.into())
    }

    pub fn conflict(msg: impl Into<String>) -> Self {
        AppError::Conflict(msg.into())
    }

    pub fn permission(msg: impl Into<String>) -> Self {
        AppError::PermissionDenied(msg.into())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;

/// Serializable error payload for Tauri commands.
#[derive(Debug, Serialize)]
pub struct ErrorPayload {
    pub kind: String,
    pub message: String,
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        ErrorPayload {
            kind: self.kind().to_string(),
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}
