//! Settings commands.
//!
//! Writes accept `serde_json::Value` so any setting type (string, number,
//! boolean, null, object) persists without a per-field command.

use std::collections::HashMap;

use serde::Deserialize;
use tauri::State;

use crate::config::{self, defaults, PersistedSetting};
use crate::error::{AppError, Result};
use crate::AppState;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Vec<PersistedSetting>> {
    config::read_all(&state.db)
}

#[tauri::command]
pub fn get_default_settings() -> Result<HashMap<String, serde_json::Value>> {
    let mut out = HashMap::new();
    for (key, value) in defaults::DEFAULTS {
        out.insert(
            (*key).to_string(),
            serde_json::from_str(value).unwrap_or(serde_json::Value::Null),
        );
    }
    Ok(out)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetSettingArgs {
    pub key: String,
    pub value: serde_json::Value,
    pub scope: Option<String>,
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, args: SetSettingArgs) -> Result<PersistedSetting> {
    let key = args.key.trim();
    if key.is_empty() {
        return Err(AppError::invalid("setting key is required"));
    }
    let scope = args.scope.unwrap_or_else(|| "application".to_string());
    let json = serde_json::to_string(&args.value)?;
    state.db.set_setting(key, &json, &scope)?;
    Ok(PersistedSetting {
        key: key.to_string(),
        value: args.value,
        scope,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetSettingsArgs {
    pub values: HashMap<String, serde_json::Value>,
    pub scope: Option<String>,
}

/// Batch write used by onboarding and the Settings "Apply" path.
#[tauri::command]
pub fn set_settings(state: State<'_, AppState>, args: SetSettingsArgs) -> Result<usize> {
    let scope = args.scope.unwrap_or_else(|| "application".to_string());
    let mut entries = Vec::with_capacity(args.values.len());
    for (key, value) in &args.values {
        if key.trim().is_empty() {
            return Err(AppError::invalid("setting keys cannot be empty"));
        }
        entries.push((key.clone(), serde_json::to_string(value)?));
    }
    let count = entries.len();
    state.db.set_settings(&entries, &scope)?;
    Ok(count)
}

/// Deletes every application setting. The frontend rehydrates defaults after.
#[tauri::command]
pub fn reset_settings(state: State<'_, AppState>) -> Result<()> {
    state.db.reset_settings()?;
    Ok(())
}
