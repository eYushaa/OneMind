//! Managed non-PTY process execution with bounded output and cancellation.

use std::collections::HashMap;
use std::io::Read;
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::error::{AppError, Result};
use crate::security::resolve_within;

const OUTPUT_LIMIT: usize = 256 * 1024;

#[derive(Default)]
struct BoundedOutput {
    bytes: Vec<u8>,
    truncated: bool,
}

impl BoundedOutput {
    fn push(&mut self, chunk: &[u8]) {
        let remaining = OUTPUT_LIMIT.saturating_sub(self.bytes.len());
        self.bytes.extend_from_slice(&chunk[..chunk.len().min(remaining)]);
        if chunk.len() > remaining {
            self.truncated = true;
        }
    }

    fn text(&self) -> String {
        String::from_utf8_lossy(&self.bytes).into_owned()
    }
}

struct ProcessSession {
    child: Child,
    stdin: Option<ChildStdin>,
    stdout: Arc<Mutex<BoundedOutput>>,
    stderr: Arc<Mutex<BoundedOutput>>,
    command: String,
    started: Instant,
    exit_code: Option<i32>,
}

#[derive(Default)]
pub struct ProcessManager {
    sessions: Mutex<HashMap<String, ProcessSession>>,
}

impl ProcessManager {
    pub fn new() -> Self {
        Self::default()
    }

    fn spawn(&self, root: &Path, arguments: &Value) -> Result<(String, String)> {
        let command = arguments["command"]
            .as_str()
            .filter(|command| !command.trim().is_empty())
            .ok_or_else(|| AppError::invalid("command is required"))?;
        let cwd = if let Some(cwd) = arguments["cwd"].as_str() {
            resolve_within(root, cwd)?
        } else {
            root.to_path_buf()
        };
        if !cwd.is_dir() {
            return Err(AppError::invalid("process working directory does not exist"));
        }
        let shell = arguments["shell"].as_str().unwrap_or_default();
        let mut process = if cfg!(windows) {
            if shell.eq_ignore_ascii_case("cmd") || shell.eq_ignore_ascii_case("cmd.exe") {
                let mut process = Command::new("cmd.exe");
                process.args(["/D", "/S", "/C", command]);
                process
            } else {
                let program = if shell.is_empty() { "powershell.exe" } else { shell };
                let mut process = Command::new(program);
                process.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command]);
                process
            }
        } else {
            let program = if shell.is_empty() { "/bin/sh" } else { shell };
            let mut process = Command::new(program);
            process.args(["-lc", command]);
            process
        };
        process
            .current_dir(cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = process.spawn()?;
        let id = uuid::Uuid::new_v4().to_string();
        let stdout = Arc::new(Mutex::new(BoundedOutput::default()));
        let stderr = Arc::new(Mutex::new(BoundedOutput::default()));
        if let Some(mut pipe) = child.stdout.take() {
            let output = Arc::clone(&stdout);
            std::thread::spawn(move || read_bounded(&mut pipe, &output));
        }
        if let Some(mut pipe) = child.stderr.take() {
            let output = Arc::clone(&stderr);
            std::thread::spawn(move || read_bounded(&mut pipe, &output));
        }
        let stdin = child.stdin.take();
        self.sessions.lock().insert(
            id.clone(),
            ProcessSession {
                child,
                stdin,
                stdout,
                stderr,
                command: command.to_string(),
                started: Instant::now(),
                exit_code: None,
            },
        );
        Ok((id, command.to_string()))
    }

    pub fn start(&self, root: &Path, arguments: &Value) -> Result<Value> {
        let (id, command) = self.spawn(root, arguments)?;
        Ok(json!({"processId": id, "command": command, "status": "running"}))
    }

    pub fn execute(
        &self,
        root: &Path,
        arguments: &Value,
        cancellation: &CancellationToken,
    ) -> Result<Value> {
        let (id, command) = self.spawn(root, arguments)?;
        let timeout = Duration::from_secs(arguments["timeoutSeconds"].as_u64().unwrap_or(120).clamp(1, 3600));
        let started = Instant::now();
        let exit = loop {
            if cancellation.is_cancelled() {
                self.stop(&id)?;
                return Err(AppError::Cancelled("process execution cancelled".into()));
            }
            if started.elapsed() >= timeout {
                self.stop(&id)?;
                return Err(AppError::Timeout(format!("command exceeded {} seconds", timeout.as_secs())));
            }
            let status = {
                let mut sessions = self.sessions.lock();
                let session = sessions.get_mut(&id).ok_or_else(|| AppError::not_found("process session"))?;
                session.child.try_wait()?
            };
            if let Some(status) = status {
                break status;
            }
            std::thread::sleep(Duration::from_millis(30));
        };
        // Give reader threads a short opportunity to drain the final bytes.
        std::thread::sleep(Duration::from_millis(30));
        let mut sessions = self.sessions.lock();
        let session = sessions.get_mut(&id).ok_or_else(|| AppError::not_found("process session"))?;
        session.exit_code = exit.code();
        let stdout = session.stdout.lock();
        let stderr = session.stderr.lock();
        Ok(json!({
            "processId": id,
            "command": command,
            "exitCode": exit.code(),
            "success": exit.success(),
            "stdout": stdout.text(),
            "stderr": stderr.text(),
            "durationMs": started.elapsed().as_millis() as u64,
            "truncated": stdout.truncated || stderr.truncated,
            "outputLimitBytes": OUTPUT_LIMIT,
        }))
    }

    pub fn output(&self, id: &str) -> Result<Value> {
        let mut sessions = self.sessions.lock();
        let session = sessions.get_mut(id).ok_or_else(|| AppError::not_found(format!("process {id}")))?;
        if let Some(status) = session.child.try_wait()? {
            session.exit_code = status.code();
        }
        let stdout = session.stdout.lock();
        let stderr = session.stderr.lock();
        Ok(json!({
            "processId": id,
            "command": session.command,
            "status": if session.exit_code.is_some() { "completed" } else { "running" },
            "exitCode": session.exit_code,
            "stdout": stdout.text(),
            "stderr": stderr.text(),
            "durationMs": session.started.elapsed().as_millis() as u64,
            "truncated": stdout.truncated || stderr.truncated,
        }))
    }

    pub fn send_input(&self, id: &str, input: &str) -> Result<()> {
        use std::io::Write;
        let mut sessions = self.sessions.lock();
        let session = sessions.get_mut(id).ok_or_else(|| AppError::not_found(format!("process {id}")))?;
        let stdin = session.stdin.as_mut().ok_or_else(|| AppError::invalid("process stdin is closed"))?;
        stdin.write_all(input.as_bytes())?;
        stdin.flush()?;
        Ok(())
    }

    pub fn stop(&self, id: &str) -> Result<()> {
        let mut sessions = self.sessions.lock();
        let session = sessions.get_mut(id).ok_or_else(|| AppError::not_found(format!("process {id}")))?;
        if session.child.try_wait()?.is_none() {
            session.child.kill()?;
        }
        session.exit_code = session.child.wait()?.code();
        Ok(())
    }

    pub fn list(&self) -> Result<Value> {
        let mut sessions = self.sessions.lock();
        let mut output = Vec::new();
        for (id, session) in sessions.iter_mut() {
            if let Some(status) = session.child.try_wait()? {
                session.exit_code = status.code();
            }
            output.push(json!({
                "processId": id,
                "command": session.command,
                "status": if session.exit_code.is_some() { "completed" } else { "running" },
                "exitCode": session.exit_code,
                "durationMs": session.started.elapsed().as_millis() as u64,
            }));
        }
        Ok(json!({"processes": output, "count": output.len()}))
    }
}

fn read_bounded(pipe: &mut impl Read, output: &Arc<Mutex<BoundedOutput>>) {
    let mut buffer = [0_u8; 8192];
    loop {
        match pipe.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => output.lock().push(&buffer[..count]),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn output_is_bounded_and_marked_truncated() {
        let mut output = BoundedOutput::default();
        output.push(&vec![b'x'; OUTPUT_LIMIT + 10]);
        assert_eq!(output.bytes.len(), OUTPUT_LIMIT);
        assert!(output.truncated);
    }

    #[test]
    fn process_cwd_cannot_escape_workspace() {
        let root = std::env::temp_dir().join(format!("onemind-process-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let manager = ProcessManager::new();
        let error = manager.start(&root, &json!({"command": "echo no", "cwd": ".."})).unwrap_err();
        assert_eq!(error.kind(), "invalid_input");
        std::fs::remove_dir_all(root).unwrap();
    }
}
