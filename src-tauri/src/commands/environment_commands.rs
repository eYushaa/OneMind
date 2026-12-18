//! Environment and terminal profile commands.

use crate::environment::{self, EnvironmentInfo};
use crate::error::Result;
use crate::terminal::{self, TerminalProfile};

#[tauri::command]
pub fn get_environment() -> Result<EnvironmentInfo> {
    environment::detect()
}

#[tauri::command]
pub fn get_terminal_profiles() -> Result<Vec<TerminalProfile>> {
    Ok(terminal::detect_profiles())
}
