//! Provider, credential-profile, model discovery and pricing commands.

use serde::Deserialize;
use tauri::State;
use tokio_util::sync::CancellationToken;

use crate::error::{AppError, Result};
use crate::providers::registry;
use crate::providers::{
    provider_for, CredentialProfile, ModelDescriptor, ProviderConfig, ProviderConnection,
    ProviderDescriptor, ProviderKind, ProviderWithModels,
};
use crate::storage::models::new_id;
use crate::AppState;

#[tauri::command]
pub fn list_provider_kinds() -> Vec<ProviderDescriptor> {
    registry::catalogue()
}

#[tauri::command]
pub fn list_providers(state: State<'_, AppState>) -> Result<Vec<ProviderWithModels>> {
    let mut providers = state.db.list_model_providers()?;
    for provider in &mut providers {
        provider.credential_profiles = state.db.list_credential_profiles(&provider.provider.id)?;
    }
    Ok(providers)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProviderArgs {
    pub id: Option<String>,
    pub kind: String,
    pub display_name: String,
    pub base_url: Option<String>,
    pub enabled: Option<bool>,
    pub is_default: Option<bool>,
    pub api_key: Option<String>,
    pub credential_label: Option<String>,
    pub credential_profile_id: Option<String>,
}

#[tauri::command]
pub fn save_provider(state: State<'_, AppState>, args: SaveProviderArgs) -> Result<ProviderWithModels> {
    let kind = ProviderKind::parse(&args.kind)?;
    if args.display_name.trim().is_empty() {
        return Err(AppError::invalid("provider display name is required"));
    }
    let existing = args.id.as_deref().map(|id| state.db.get_provider(id)).transpose()?;
    let id = args.id.unwrap_or_else(new_id);
    if let Some(profile_id) = args.credential_profile_id.as_deref() {
        state.db.require_credential_profile(&id, profile_id)?;
    }
    let base_url = args
        .base_url
        .filter(|url| !url.trim().is_empty())
        .or_else(|| existing.as_ref().and_then(|config| config.base_url.clone()))
        .or_else(|| kind.default_base_url().map(str::to_string));
    if base_url.is_none() {
        return Err(AppError::invalid("base URL is required for this provider"));
    }
    if let Some(url) = &base_url {
        let parsed = reqwest::Url::parse(url).map_err(|_| AppError::invalid("invalid provider base URL"))?;
        if !matches!(parsed.scheme(), "http" | "https") {
            return Err(AppError::invalid("provider base URL must use HTTP or HTTPS"));
        }
    }
    let key = args.api_key.as_deref().map(str::trim).filter(|key| !key.is_empty());
    let credential_profile_id = args.credential_profile_id
        .or_else(|| existing.as_ref().and_then(|config| config.credential_profile_id.clone()))
        .or_else(|| key.map(|_| new_id()));
    let new_profile = if key.is_some() {
        let profile = credential_profile_id.clone().ok_or_else(|| AppError::internal("missing credential profile"))?;
        let timestamp = crate::storage::models::now_ms();
        Some(CredentialProfile {
            id: profile,
            provider_id: id.clone(),
            label: args.credential_label.unwrap_or_else(|| "Default".into()),
            storage_kind: "os_keychain".into(),
            has_credential: true,
            is_active: true,
            created_at: timestamp,
            updated_at: timestamp,
        })
    } else {
        None
    };
    let has_credential = new_profile.is_some() || existing.as_ref().is_some_and(|config| config.has_credential);
    if kind.requires_credentials() && !has_credential {
        return Err(AppError::invalid("an API key is required for this provider"));
    }
    let config = ProviderConfig {
        id: id.clone(),
        kind: args.kind,
        display_name: args.display_name.trim().to_string(),
        base_url,
        enabled: args.enabled.unwrap_or(true),
        is_default: args.is_default.unwrap_or(false),
        status: if has_credential || !kind.requires_credentials() { "configured" } else { "unconfigured" }.into(),
        credential_profile_id,
        has_credential,
    };
    state.db.save_provider(&config, new_profile.as_ref(), || {
        if let (Some(profile), Some(key)) = (&new_profile, key) {
            state.secrets.set("provider", &profile.id, key)?;
        }
        Ok(())
    })?;
    Ok(ProviderWithModels {
        credential_profiles: state.db.list_credential_profiles(&id)?,
        provider: config,
        models: state
            .db
            .list_model_providers()?
            .into_iter()
            .find(|provider| provider.provider.id == id)
            .map(|provider| provider.models)
            .unwrap_or_default(),
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCredentialProfileArgs {
    pub provider_id: String,
    pub profile_id: Option<String>,
    pub label: String,
    pub api_key: Option<String>,
    pub activate: Option<bool>,
}

#[tauri::command]
pub fn save_credential_profile(state: State<'_, AppState>, args: SaveCredentialProfileArgs) -> Result<Vec<CredentialProfile>> {
    if args.label.trim().is_empty() {
        return Err(AppError::invalid("credential profile label is required"));
    }
    let provider = state.db.get_provider(&args.provider_id)?;
    if let Some(profile_id) = args.profile_id.as_deref() {
        state.db.require_credential_profile(&args.provider_id, profile_id)?;
    }
    let id = args.profile_id.unwrap_or_else(new_id);
    let existing = state.db.list_credential_profiles(&args.provider_id)?
        .into_iter().find(|profile| profile.id == id);
    let has_credential = if let Some(key) = args.api_key.filter(|key| !key.trim().is_empty()) {
        state.secrets.set("provider", &id, key.trim())?;
        true
    } else {
        existing.as_ref().is_some_and(|profile| profile.has_credential)
    };
    if provider.kind != "custom" && !matches!(provider.kind.as_str(), "ollama" | "lm-studio") && !has_credential {
        return Err(AppError::invalid("an API key is required for a new credential profile"));
    }
    let timestamp = crate::storage::models::now_ms();
    state.db.save_credential_profile(&CredentialProfile {
        id: id.clone(),
        provider_id: args.provider_id.clone(),
        label: args.label.trim().to_string(),
        storage_kind: "os_keychain".into(),
        has_credential,
        is_active: args.activate.unwrap_or(existing.is_none()),
        created_at: existing.map(|profile| profile.created_at).unwrap_or(timestamp),
        updated_at: timestamp,
    })?;
    if args.activate.unwrap_or(true) {
        state.db.set_credential_profile(&args.provider_id, &id)?;
    }
    state.db.list_credential_profiles(&args.provider_id)
}

#[tauri::command]
pub fn select_credential_profile(state: State<'_, AppState>, provider_id: String, profile_id: String) -> Result<Vec<CredentialProfile>> {
    state.db.set_credential_profile(&provider_id, &profile_id)?;
    state.db.list_credential_profiles(&provider_id)
}

#[tauri::command]
pub fn delete_credential_profile(state: State<'_, AppState>, provider_id: String, profile_id: String) -> Result<Vec<CredentialProfile>> {
    state.db.require_credential_profile(&provider_id, &profile_id)?;
    state.secrets.delete("provider", &profile_id)?;
    state.db.delete_credential_profile(&provider_id, &profile_id)?;
    state.db.list_credential_profiles(&provider_id)
}

#[tauri::command]
pub fn delete_provider(state: State<'_, AppState>, id: String) -> Result<()> {
    for profile in state.db.list_credential_profiles(&id)? {
        state.secrets.delete("provider", &profile.id)?;
    }
    state.db.delete_provider(&id)
}

fn connection(state: &AppState, id: &str) -> Result<(ProviderConnection, ProviderKind)> {
    let config = state.db.get_provider(id)?;
    if !config.enabled {
        return Err(AppError::Unavailable("provider is disabled".into()));
    }
    let kind = ProviderKind::parse(&config.kind)?;
    let api_key = match &config.credential_profile_id {
        Some(profile) => state.secrets.get("provider", profile)?,
        None => None,
    };
    if kind.requires_credentials() && api_key.is_none() {
        return Err(AppError::Authentication("no API key is stored for this provider".into()));
    }
    Ok((ProviderConnection { config, api_key }, kind))
}

#[tauri::command]
pub async fn test_provider(state: State<'_, AppState>, id: String) -> Result<usize> {
    let (connection, kind) = connection(&state, &id)?;
    let provider = provider_for(kind)?;
    match provider.list_models(&connection).await {
        Ok(models) => {
            state.db.set_provider_status(&id, "reachable")?;
            Ok(models.len())
        }
        Err(error) => {
            state.db.set_provider_status(&id, "error")?;
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn discover_models(state: State<'_, AppState>, id: String) -> Result<Vec<ModelDescriptor>> {
    let (connection, kind) = connection(&state, &id)?;
    let discovered = provider_for(kind)?.list_models(&connection).await?;
    state.db.cache_discovered_models(&connection.config, &discovered)?;
    Ok(state
        .db
        .list_model_providers()?
        .into_iter()
        .find(|provider| provider.provider.id == id)
        .map(|provider| provider.models)
        .unwrap_or_default())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddModelArgs {
    pub provider_id: String,
    pub model_key: String,
    pub display_name: Option<String>,
    pub context_window: Option<i64>,
    pub max_output_tokens: Option<i64>,
    pub supports_tools: Option<bool>,
    pub supports_vision: Option<bool>,
    pub input_price_per_mtok: Option<f64>,
    pub output_price_per_mtok: Option<f64>,
}

#[tauri::command]
pub fn add_model(state: State<'_, AppState>, args: AddModelArgs) -> Result<ModelDescriptor> {
    if args.model_key.trim().is_empty() {
        return Err(AppError::invalid("model key is required"));
    }
    let provider = state.db.get_provider(&args.provider_id)?;
    let model = ModelDescriptor {
        id: new_id(),
        provider_id: args.provider_id,
        model_key: args.model_key.trim().to_string(),
        display_name: args.display_name.unwrap_or_else(|| args.model_key.clone()),
        context_window: args.context_window,
        max_output_tokens: args.max_output_tokens,
        supports_tools: args.supports_tools.unwrap_or(true),
        supports_vision: args.supports_vision.unwrap_or(false),
        enabled: true,
        favorite: false,
        is_local: matches!(provider.kind.as_str(), "ollama" | "lm-studio"),
        input_price_per_mtok: args.input_price_per_mtok,
        output_price_per_mtok: args.output_price_per_mtok,
    };
    state.db.upsert_model(&model)?;
    state.db.list_model_providers()?.into_iter()
        .find(|provider| provider.provider.id == model.provider_id)
        .and_then(|provider| provider.models.into_iter().find(|candidate| candidate.model_key == model.model_key))
        .ok_or_else(|| AppError::internal("saved model could not be reloaded"))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateModelArgs {
    pub id: String,
    pub favorite: Option<bool>,
    pub enabled: Option<bool>,
    #[serde(default, deserialize_with = "double_option")]
    pub input_price_per_mtok: Option<Option<f64>>,
    #[serde(default, deserialize_with = "double_option")]
    pub output_price_per_mtok: Option<Option<f64>>,
}

fn double_option<'de, D>(deserializer: D) -> std::result::Result<Option<Option<f64>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Ok(Some(Option::<f64>::deserialize(deserializer)?))
}

#[tauri::command]
pub fn update_model(state: State<'_, AppState>, args: UpdateModelArgs) -> Result<ModelDescriptor> {
    state.db.update_model_preferences(&args.id, args.favorite, args.enabled, args.input_price_per_mtok, args.output_price_per_mtok)?;
    state.db.get_model(&args.id)
}

#[tauri::command]
pub fn delete_model(state: State<'_, AppState>, id: String) -> Result<()> {
    let conn = state.db.raw_lock();
    conn.execute("DELETE FROM models WHERE id=?1", rusqlite::params![id])?;
    Ok(())
}

#[tauri::command]
pub fn credential_storage_status(state: State<'_, AppState>) -> bool {
    state.secrets.is_available()
}

#[allow(dead_code)]
fn _cancellation_contract() -> CancellationToken {
    CancellationToken::new()
}
