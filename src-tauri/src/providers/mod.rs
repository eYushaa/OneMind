//! Real model-provider transports and their wire-format parsers.

use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use crate::error::{AppError, Result};

pub mod registry;

pub use registry::PROVIDER_KINDS;

const PROVIDER_CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const PROVIDER_REQUEST_TIMEOUT: Duration = Duration::from_secs(180);
/// Maximum time to wait for response headers (the first byte of a streaming reply).
const PROVIDER_RESPONSE_TIMEOUT: Duration = Duration::from_secs(60);
/// Maximum silent gap while reading a streaming response before it is treated as stalled.
const PROVIDER_STREAM_IDLE_TIMEOUT: Duration = Duration::from_secs(60);
const PROVIDER_MAX_ATTEMPTS: u32 = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ProviderKind {
    Anthropic,
    OpenAi,
    OpenAiCompatible,
    Google,
    Ollama,
    LmStudio,
    AzureOpenAi,
    Bedrock,
    OpenRouter,
    Nvidia,
    Groq,
    Custom,
}

impl ProviderKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Anthropic => "anthropic",
            Self::OpenAi => "openai",
            Self::OpenAiCompatible => "openai-compatible",
            Self::Google => "google",
            Self::Ollama => "ollama",
            Self::LmStudio => "lm-studio",
            Self::AzureOpenAi => "azure-openai",
            Self::Bedrock => "bedrock",
            Self::OpenRouter => "openrouter",
            Self::Nvidia => "nvidia",
            Self::Groq => "groq",
            Self::Custom => "custom",
        }
    }

    pub fn parse(value: &str) -> Result<Self> {
        match value {
            "anthropic" => Ok(Self::Anthropic),
            "openai" => Ok(Self::OpenAi),
            "openai-compatible" => Ok(Self::OpenAiCompatible),
            "google" => Ok(Self::Google),
            "ollama" => Ok(Self::Ollama),
            "lm-studio" => Ok(Self::LmStudio),
            "azure-openai" => Ok(Self::AzureOpenAi),
            "bedrock" => Ok(Self::Bedrock),
            "openrouter" => Ok(Self::OpenRouter),
            "nvidia" => Ok(Self::Nvidia),
            "groq" => Ok(Self::Groq),
            "custom" => Ok(Self::Custom),
            other => Err(AppError::invalid(format!("unknown provider kind: {other}"))),
        }
    }

    pub fn requires_credentials(&self) -> bool {
        !matches!(self, Self::Ollama | Self::LmStudio | Self::Custom)
    }

    pub fn default_base_url(&self) -> Option<&'static str> {
        match self {
            Self::Anthropic => Some("https://api.anthropic.com"),
            Self::OpenAi => Some("https://api.openai.com/v1"),
            Self::Google => Some("https://generativelanguage.googleapis.com/v1beta"),
            Self::Ollama => Some("http://127.0.0.1:11434"),
            Self::LmStudio => Some("http://127.0.0.1:1234/v1"),
            Self::OpenRouter => Some("https://openrouter.ai/api/v1"),
            Self::Nvidia => Some("https://integrate.api.nvidia.com/v1"),
            Self::Groq => Some("https://api.groq.com/openai/v1"),
            Self::AzureOpenAi | Self::Bedrock | Self::OpenAiCompatible | Self::Custom => None,
        }
    }

    fn wire_format(&self) -> WireFormat {
        match self {
            Self::Anthropic => WireFormat::Anthropic,
            Self::Google => WireFormat::Gemini,
            Self::Ollama => WireFormat::Ollama,
            Self::AzureOpenAi | Self::Bedrock => WireFormat::Unsupported,
            _ => WireFormat::OpenAi,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum WireFormat {
    OpenAi,
    Anthropic,
    Gemini,
    Ollama,
    Unsupported,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderDescriptor {
    pub kind: String,
    pub display_name: String,
    pub requires_credentials: bool,
    pub default_base_url: Option<String>,
    pub is_local: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderConfig {
    pub id: String,
    pub kind: String,
    pub display_name: String,
    pub base_url: Option<String>,
    pub enabled: bool,
    pub is_default: bool,
    pub status: String,
    #[serde(default)]
    pub credential_profile_id: Option<String>,
    #[serde(default)]
    pub has_credential: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialProfile {
    pub id: String,
    pub provider_id: String,
    pub label: String,
    pub storage_kind: String,
    pub has_credential: bool,
    pub is_active: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderWithModels {
    #[serde(flatten)]
    pub provider: ProviderConfig,
    pub models: Vec<ModelDescriptor>,
    #[serde(default)]
    pub credential_profiles: Vec<CredentialProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelDescriptor {
    pub id: String,
    pub provider_id: String,
    pub model_key: String,
    pub display_name: String,
    pub context_window: Option<i64>,
    pub max_output_tokens: Option<i64>,
    pub supports_tools: bool,
    pub supports_vision: bool,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub is_local: bool,
    pub input_price_per_mtok: Option<f64>,
    pub output_price_per_mtok: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tool_calls: Vec<ProviderToolCall>,
}

impl ChatMessage {
    pub fn user(content: impl Into<String>) -> Self {
        Self {
            role: "user".into(),
            content: content.into(),
            tool_call_id: None,
            tool_calls: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionRequest {
    pub model: String,
    pub messages: Vec<ChatMessage>,
    pub system: Option<String>,
    pub tools: Vec<Value>,
    pub max_output_tokens: u32,
    pub temperature: Option<f32>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenUsage {
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cached_tokens: i64,
    pub reported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub enum ProviderEvent {
    TextDelta { text: String },
    ReasoningDelta { text: String },
    ToolCall { call: ProviderToolCall },
    Usage { usage: TokenUsage },
    Done,
}

#[derive(Debug, Clone)]
pub struct ProviderConnection {
    pub config: ProviderConfig,
    pub api_key: Option<String>,
}

#[async_trait]
pub trait ModelProvider: Send + Sync {
    fn descriptor(&self) -> ProviderDescriptor;
    async fn list_models(&self, connection: &ProviderConnection) -> Result<Vec<ModelDescriptor>>;
    async fn stream_completion(
        &self,
        connection: &ProviderConnection,
        request: CompletionRequest,
        events: mpsc::UnboundedSender<ProviderEvent>,
        cancellation: CancellationToken,
    ) -> Result<TokenUsage>;
}

pub struct HttpProvider {
    kind: ProviderKind,
    client: reqwest::Client,
    response_timeout: Duration,
    stream_idle_timeout: Duration,
}

impl HttpProvider {
    pub fn new(kind: ProviderKind) -> Result<Self> {
        Self::with_timeouts(
            kind,
            PROVIDER_RESPONSE_TIMEOUT,
            PROVIDER_STREAM_IDLE_TIMEOUT,
        )
    }

    fn with_timeouts(
        kind: ProviderKind,
        response_timeout: Duration,
        stream_idle_timeout: Duration,
    ) -> Result<Self> {
        let client = reqwest::Client::builder()
            .connect_timeout(PROVIDER_CONNECT_TIMEOUT)
            .timeout(PROVIDER_REQUEST_TIMEOUT)
            .user_agent("OneMind/0.1")
            .build()
            .map_err(|error| AppError::Unavailable(error.to_string()))?;
        Ok(Self {
            kind,
            client,
            response_timeout,
            stream_idle_timeout,
        })
    }

    fn base_url(connection: &ProviderConnection) -> Result<String> {
        connection
            .config
            .base_url
            .as_deref()
            .filter(|url| !url.trim().is_empty())
            .map(|url| url.trim_end_matches('/').to_string())
            .ok_or_else(|| AppError::invalid("a provider base URL is required"))
    }

    fn endpoint(connection: &ProviderConnection, path: &str) -> Result<String> {
        Ok(format!("{}{}", Self::base_url(connection)?, path))
    }

    fn authorize(
        &self,
        mut request: reqwest::RequestBuilder,
        connection: &ProviderConnection,
    ) -> reqwest::RequestBuilder {
        if let Some(key) = connection.api_key.as_deref() {
            request = match self.kind {
                ProviderKind::Anthropic => request
                    .header("x-api-key", key)
                    .header("anthropic-version", "2023-06-01"),
                ProviderKind::Google => request.header("x-goog-api-key", key),
                _ => request.bearer_auth(key),
            };
        }
        if self.kind == ProviderKind::OpenRouter {
            request = request.header("HTTP-Referer", "https://localhost.onemind");
        }
        request
    }

    fn response_timeout_error(&self, connection: &ProviderConnection, model: Option<&str>) -> AppError {
        let model = model.map(|model| format!(" (model {model})")).unwrap_or_default();
        AppError::Timeout(format!(
            "provider '{}' did not return a response within {}{}; it may be overloaded or unavailable",
            connection.config.display_name,
            describe_duration(self.response_timeout),
            model
        ))
    }

    fn stream_stalled_error(&self, connection: &ProviderConnection, model: &str) -> AppError {
        AppError::Timeout(format!(
            "provider '{}' stopped streaming for {} before finishing model {}; the partial reply was kept",
            connection.config.display_name,
            describe_duration(self.stream_idle_timeout),
            model
        ))
    }

    async fn send_with_retry(
        &self,
        connection: &ProviderConnection,
        method: reqwest::Method,
        url: &str,
        body: Option<Value>,
        model: Option<&str>,
        cancellation: &CancellationToken,
    ) -> Result<reqwest::Response> {
        let mut attempt = 0_u32;
        loop {
            if cancellation.is_cancelled() {
                return Err(AppError::Cancelled("provider request cancelled".into()));
            }
            let mut builder = self.client.request(method.clone(), url);
            if let Some(payload) = body.clone() {
                builder = builder.json(&payload);
            }
            builder = self.authorize(builder, connection);
            let result = tokio::select! {
                () = cancellation.cancelled() => {
                    return Err(AppError::Cancelled("provider request cancelled".into()));
                }
                result = tokio::time::timeout(self.response_timeout, builder.send()) => result,
            };
            let response = match result {
                Ok(Ok(response)) => response,
                // A timeout means the provider is silent. Retrying multiplies the wait
                // while the user is left looking at "Thinking", so surface it immediately.
                Ok(Err(error)) if error.is_timeout() => {
                    return Err(self.response_timeout_error(connection, model));
                }
                Ok(Err(error))
                    if attempt + 1 < PROVIDER_MAX_ATTEMPTS
                        && (error.is_connect() || error.is_request()) =>
                {
                    attempt += 1;
                    let delay = 1_u64 << attempt.min(3);
                    tokio::select! {
                        () = cancellation.cancelled() => {
                            return Err(AppError::Cancelled("provider request cancelled".into()));
                        }
                        () = tokio::time::sleep(Duration::from_secs(delay)) => {}
                    }
                    continue;
                }
                Ok(Err(error)) => return Err(AppError::Unavailable(error.to_string())),
                Err(_) => return Err(self.response_timeout_error(connection, model)),
            };
            let status = response.status();
            if status.is_success() {
                return Ok(response);
            }
            let retry_after = response
                .headers()
                .get("retry-after")
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.parse::<u64>().ok())
                .unwrap_or(1_u64 << attempt.min(3));
            let response_body = match tokio::time::timeout(self.response_timeout, response.text()).await {
                Ok(Ok(body)) => body,
                Ok(Err(error)) => error.to_string(),
                Err(_) => "timed out while reading the provider error response".into(),
            };
            let message = provider_error_message(&response_body);
            if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
                if attempt + 1 >= PROVIDER_MAX_ATTEMPTS {
                    return Err(AppError::RateLimited(message));
                }
            } else if status == reqwest::StatusCode::UNAUTHORIZED
                || status == reqwest::StatusCode::FORBIDDEN
            {
                return Err(AppError::Authentication(message));
            } else if status.is_server_error() && attempt + 1 < PROVIDER_MAX_ATTEMPTS {
                // Retry below.
            } else {
                return Err(AppError::Unavailable(format!("HTTP {status}: {message}")));
            }
            attempt += 1;
            tokio::select! {
                () = cancellation.cancelled() => {
                    return Err(AppError::Cancelled("provider request cancelled".into()));
                }
                () = tokio::time::sleep(Duration::from_secs(retry_after.min(15))) => {}
            }
        }
    }

    fn completion_body(&self, request: &CompletionRequest) -> Result<Value> {
        match self.kind.wire_format() {
            WireFormat::OpenAi => {
                let messages: Vec<Value> = request
                    .messages
                    .iter()
                    .map(|message| {
                        let mut value = json!({
                            "role": message.role,
                            "content": message.content,
                        });
                        if let Some(id) = &message.tool_call_id {
                            value["tool_call_id"] = json!(id);
                        }
                        if !message.tool_calls.is_empty() {
                            value["tool_calls"] = json!(message.tool_calls.iter().map(|call| json!({
                                "id": call.id,
                                "type": "function",
                                "function": { "name": call.name, "arguments": call.arguments.to_string() }
                            })).collect::<Vec<_>>());
                        }
                        value
                    })
                    .collect();
                let mut all = Vec::new();
                if let Some(system) = &request.system {
                    all.push(json!({"role": "system", "content": system}));
                }
                all.extend(messages);
                let mut body = json!({
                    "model": request.model,
                    "messages": all,
                    "stream": true,
                    "stream_options": {"include_usage": true},
                    "max_tokens": request.max_output_tokens,
                });
                if let Some(temperature) = request.temperature {
                    body["temperature"] = json!(temperature);
                }
                if !request.tools.is_empty() {
                    body["tools"] = json!(request.tools.iter().map(|tool| json!({
                        "type": "function", "function": tool
                    })).collect::<Vec<_>>());
                    body["tool_choice"] = json!("auto");
                }
                Ok(body)
            }
            WireFormat::Anthropic => {
                let messages = anthropic_messages(request);
                let mut body = json!({
                    "model": request.model,
                    "messages": messages,
                    "system": request.system,
                    "stream": true,
                    "max_tokens": request.max_output_tokens,
                });
                if let Some(temperature) = request.temperature {
                    body["temperature"] = json!(temperature);
                }
                if !request.tools.is_empty() {
                    body["tools"] = json!(request.tools.iter().map(|tool| json!({
                        "name": tool["name"], "description": tool["description"],
                        "input_schema": tool["parameters"],
                    })).collect::<Vec<_>>());
                }
                Ok(body)
            }
            WireFormat::Gemini => {
                let contents = gemini_contents(request);
                let mut body = json!({
                    "contents": contents,
                    "systemInstruction": request.system.as_ref().map(|text| json!({"parts": [{"text": text}]})),
                    "generationConfig": {"maxOutputTokens": request.max_output_tokens},
                });
                if let Some(temperature) = request.temperature {
                    body["generationConfig"]["temperature"] = json!(temperature);
                }
                if !request.tools.is_empty() {
                    body["tools"] = json!([{"functionDeclarations": request.tools.iter().map(|tool| json!({
                        "name": tool["name"], "description": tool["description"],
                        "parameters": tool["parameters"],
                    })).collect::<Vec<_>>()}]);
                }
                Ok(body)
            }
            WireFormat::Ollama => {
                let mut messages = Vec::new();
                if let Some(system) = &request.system {
                    messages.push(json!({"role": "system", "content": system}));
                }
                messages.extend(request.messages.iter().map(|message| {
                    let mut value = json!({"role": message.role, "content": message.content});
                    if let Some(id) = &message.tool_call_id {
                        value["tool_call_id"] = json!(id);
                    }
                    if !message.tool_calls.is_empty() {
                        value["tool_calls"] = json!(message.tool_calls.iter().map(|call| json!({
                            "id": call.id,
                            "type": "function",
                            "function": {"name": call.name, "arguments": call.arguments}
                        })).collect::<Vec<_>>());
                    }
                    value
                }));
                let mut body = json!({
                    "model": request.model, "messages": messages, "stream": true,
                    "options": {"num_predict": request.max_output_tokens},
                });
                if !request.tools.is_empty() {
                    body["tools"] = json!(request.tools.iter().map(|tool| json!({
                        "type": "function", "function": tool
                    })).collect::<Vec<_>>());
                }
                Ok(body)
            }
            WireFormat::Unsupported => Err(AppError::NotImplemented(format!(
                "{} transport is not supported; use its OpenAI-compatible endpoint",
                self.kind.as_str()
            ))),
        }
    }

    fn completion_url(&self, connection: &ProviderConnection, model: &str) -> Result<String> {
        match self.kind.wire_format() {
            WireFormat::OpenAi => Self::endpoint(connection, "/chat/completions"),
            WireFormat::Anthropic => Self::endpoint(connection, "/v1/messages"),
            WireFormat::Gemini => Self::endpoint(
                connection,
                &format!("/models/{model}:streamGenerateContent?alt=sse"),
            ),
            WireFormat::Ollama => Self::endpoint(connection, "/api/chat"),
            WireFormat::Unsupported => Err(AppError::NotImplemented("unsupported transport".into())),
        }
    }

    async fn discover(&self, connection: &ProviderConnection) -> Result<Vec<ModelDescriptor>> {
        let (path, format) = match self.kind.wire_format() {
            WireFormat::OpenAi => ("/models", WireFormat::OpenAi),
            WireFormat::Anthropic => ("/v1/models", WireFormat::Anthropic),
            WireFormat::Gemini => ("/models", WireFormat::Gemini),
            WireFormat::Ollama => ("/api/tags", WireFormat::Ollama),
            WireFormat::Unsupported => {
                return Err(AppError::NotImplemented("model discovery is unsupported".into()));
            }
        };
        let response = self
            .send_with_retry(
                connection,
                reqwest::Method::GET,
                &Self::endpoint(connection, path)?,
                None,
                None,
                &CancellationToken::new(),
            )
            .await?;
        let payload: Value = response
            .json()
            .await
            .map_err(|error| AppError::Unavailable(error.to_string()))?;
        let rows = match format {
            WireFormat::Ollama => payload["models"].as_array().cloned().unwrap_or_default(),
            _ => payload["data"]
                .as_array()
                .or_else(|| payload["models"].as_array())
                .cloned()
                .unwrap_or_default(),
        };
        Ok(rows
            .iter()
            .filter_map(|row| {
                let key = row["id"]
                    .as_str()
                    .or_else(|| row["name"].as_str())?
                    .trim_start_matches("models/")
                    .to_string();
                if !is_chat_candidate(&key, row) {
                    return None;
                }
                Some(model_from_discovery(
                    &connection.config.id,
                    self.kind,
                    &key,
                    row,
                ))
            })
            .collect())
    }
}

#[async_trait]
impl ModelProvider for HttpProvider {
    fn descriptor(&self) -> ProviderDescriptor {
        ProviderDescriptor {
            kind: self.kind.as_str().into(),
            display_name: self.kind.as_str().into(),
            requires_credentials: self.kind.requires_credentials(),
            default_base_url: self.kind.default_base_url().map(str::to_string),
            is_local: matches!(self.kind, ProviderKind::Ollama | ProviderKind::LmStudio),
        }
    }

    async fn list_models(&self, connection: &ProviderConnection) -> Result<Vec<ModelDescriptor>> {
        self.discover(connection).await
    }

    async fn stream_completion(
        &self,
        connection: &ProviderConnection,
        request: CompletionRequest,
        events: mpsc::UnboundedSender<ProviderEvent>,
        cancellation: CancellationToken,
    ) -> Result<TokenUsage> {
        let body = self.completion_body(&request)?;
        let url = self.completion_url(connection, &request.model)?;
        let model = request.model.clone();
        let response = self
            .send_with_retry(
                connection,
                reqwest::Method::POST,
                &url,
                Some(body),
                Some(&model),
                &cancellation,
            )
            .await?;
        let mut stream = response.bytes_stream();
        let mut buffer = Vec::new();
        let mut parser = StreamParser::new(self.kind.wire_format());
        let mut produced = false;
        loop {
            let next = tokio::select! {
                () = cancellation.cancelled() => {
                    return Err(AppError::Cancelled("model stream cancelled".into()));
                }
                next = tokio::time::timeout(self.stream_idle_timeout, stream.next()) => next,
            };
            let chunk = match next {
                Ok(Some(chunk)) => chunk,
                Ok(None) => break,
                Err(_) => return Err(self.stream_stalled_error(connection, &model)),
            };
            let bytes = match chunk {
                Ok(bytes) => bytes,
                Err(error) if error.is_timeout() => {
                    return Err(self.stream_stalled_error(connection, &model));
                }
                Err(error) => {
                    return Err(AppError::Unavailable(format!(
                        "provider '{}' stream failed: {error}",
                        connection.config.display_name
                    )));
                }
            };
            buffer.extend_from_slice(&bytes);
            let frames = take_frames(&mut buffer, self.kind.wire_format() == WireFormat::Ollama);
            for frame in frames {
                for event in parser.push(&frame)? {
                    if provider_event_has_content(&event) {
                        produced = true;
                    }
                    let _ = events.send(event);
                }
            }
        }
        if !buffer.iter().all(u8::is_ascii_whitespace) {
            buffer.push(b'\n');
            for frame in take_frames(&mut buffer, self.kind.wire_format() == WireFormat::Ollama) {
                for event in parser.push(&frame)? {
                    if provider_event_has_content(&event) {
                        produced = true;
                    }
                    let _ = events.send(event);
                }
            }
        }
        for event in parser.finish()? {
            if provider_event_has_content(&event) {
                produced = true;
            }
            let _ = events.send(event);
        }
        if !produced {
            return Err(AppError::Unavailable(format!(
                "provider '{}' returned an empty response for model {model}",
                connection.config.display_name
            )));
        }
        let _ = events.send(ProviderEvent::Done);
        Ok(parser.usage)
    }
}

pub fn provider_for(kind: ProviderKind) -> Result<Arc<dyn ModelProvider>> {
    Ok(Arc::new(HttpProvider::new(kind)?))
}

fn describe_duration(duration: Duration) -> String {
    let seconds = duration.as_secs_f64();
    if seconds >= 60.0 && (seconds % 60.0).abs() < f64::EPSILON {
        format!("{}m", (seconds / 60.0) as u64)
    } else if seconds >= 1.0 {
        format!("{}s", seconds.round() as u64)
    } else {
        format!("{}ms", duration.as_millis())
    }
}

fn provider_event_has_content(event: &ProviderEvent) -> bool {
    match event {
        ProviderEvent::TextDelta { text } | ProviderEvent::ReasoningDelta { text } => {
            !text.is_empty()
        }
        ProviderEvent::ToolCall { .. } => true,
        ProviderEvent::Usage { .. } | ProviderEvent::Done => false,
    }
}

fn provider_error_message(body: &str) -> String {
    serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| {
            value["error"]["message"]
                .as_str()
                .or_else(|| value["message"].as_str())
                .map(str::to_string)
        })
        .unwrap_or_else(|| body.chars().take(1000).collect())
}

fn take_frames(buffer: &mut Vec<u8>, ndjson: bool) -> Vec<String> {
    let mut frames = Vec::new();
    while let Some(index) = buffer.iter().position(|byte| *byte == b'\n') {
        let line = String::from_utf8_lossy(&buffer[..index]).trim().to_string();
        buffer.drain(..=index);
        if ndjson {
            if !line.is_empty() {
                frames.push(line);
            }
        } else if let Some(data) = line.strip_prefix("data:") {
            let data = data.trim();
            if !data.is_empty() && data != "[DONE]" {
                frames.push(data.to_string());
            }
        } else if line.starts_with('{') {
            // Some compatible endpoints send a single JSON reply despite stream=true.
            frames.push(line);
        }
    }
    frames
}

#[derive(Default)]
struct PendingToolCall {
    id: String,
    name: String,
    arguments: String,
}

struct StreamParser {
    format: WireFormat,
    usage: TokenUsage,
    openai_calls: BTreeMap<usize, PendingToolCall>,
    anthropic_calls: BTreeMap<usize, PendingToolCall>,
}

impl StreamParser {
    fn new(format: WireFormat) -> Self {
        Self {
            format,
            usage: TokenUsage::default(),
            openai_calls: BTreeMap::new(),
            anthropic_calls: BTreeMap::new(),
        }
    }

    fn finish(&mut self) -> Result<Vec<ProviderEvent>> {
        let mut events = Vec::new();
        for (_, pending) in std::mem::take(&mut self.openai_calls) {
            events.push(ProviderEvent::ToolCall { call: finish_tool_call(pending)? });
        }
        for (_, pending) in std::mem::take(&mut self.anthropic_calls) {
            events.push(ProviderEvent::ToolCall { call: finish_tool_call(pending)? });
        }
        Ok(events)
    }

    fn push(&mut self, frame: &str) -> Result<Vec<ProviderEvent>> {
        let value: Value = serde_json::from_str(frame)
            .map_err(|error| AppError::Unavailable(format!("invalid provider stream: {error}")))?;
        if value["error"].is_object() {
            return Err(AppError::Unavailable(provider_error_message(frame)));
        }
        match self.format {
            WireFormat::OpenAi => self.parse_openai(&value),
            WireFormat::Anthropic => self.parse_anthropic(&value),
            WireFormat::Gemini => self.parse_gemini(&value),
            WireFormat::Ollama => self.parse_ollama(&value),
            WireFormat::Unsupported => Ok(Vec::new()),
        }
    }

    fn parse_openai(&mut self, value: &Value) -> Result<Vec<ProviderEvent>> {
        let mut events = Vec::new();
        if let Some(usage) = value.get("usage").filter(|usage| !usage.is_null()) {
            self.usage = TokenUsage {
                input_tokens: usage["prompt_tokens"].as_i64().unwrap_or(0),
                output_tokens: usage["completion_tokens"].as_i64().unwrap_or(0),
                cached_tokens: usage["prompt_tokens_details"]["cached_tokens"]
                    .as_i64()
                    .unwrap_or(0),
                reported: true,
            };
            events.push(ProviderEvent::Usage {
                usage: self.usage.clone(),
            });
        }
        for choice in value["choices"].as_array().into_iter().flatten() {
            let delta = choice.get("delta").filter(|value| value.is_object()).unwrap_or(&choice["message"]);
            if let Some(text) = delta["reasoning_content"].as_str()
                .or_else(|| delta["reasoning"].as_str()).filter(|text| !text.is_empty())
            {
                events.push(ProviderEvent::ReasoningDelta { text: text.into() });
            } else if let Some(details) = delta["reasoning_details"].as_array() {
                for detail in details {
                    if detail["type"] == "reasoning.summary" {
                        if let Some(summary) = detail["summary"].as_str() {
                            events.push(ProviderEvent::ReasoningDelta { text: summary.into() });
                        }
                    }
                }
            }
            if let Some(text) = delta["content"].as_str() {
                if !text.is_empty() {
                    events.push(ProviderEvent::TextDelta { text: text.into() });
                }
            }
            for call in delta["tool_calls"].as_array().into_iter().flatten() {
                let index = call["index"].as_u64().unwrap_or(0) as usize;
                let pending = self.openai_calls.entry(index).or_default();
                if let Some(id) = call["id"].as_str() {
                    pending.id = id.into();
                }
                if let Some(name) = call["function"]["name"].as_str() {
                    pending.name.push_str(name);
                }
                if let Some(arguments) = call["function"]["arguments"].as_str() {
                    pending.arguments.push_str(arguments);
                }
            }
            if choice["finish_reason"].as_str() == Some("tool_calls") {
                for (_, pending) in std::mem::take(&mut self.openai_calls) {
                    events.push(ProviderEvent::ToolCall {
                        call: finish_tool_call(pending)?,
                    });
                }
            }
        }
        Ok(events)
    }

    fn parse_anthropic(&mut self, value: &Value) -> Result<Vec<ProviderEvent>> {
        let mut events = Vec::new();
        match value["type"].as_str().unwrap_or_default() {
            "content_block_start" if value["content_block"]["type"] == "tool_use" => {
                let index = value["index"].as_u64().unwrap_or(0) as usize;
                self.anthropic_calls.insert(
                    index,
                    PendingToolCall {
                        id: value["content_block"]["id"].as_str().unwrap_or_default().into(),
                        name: value["content_block"]["name"].as_str().unwrap_or_default().into(),
                        arguments: String::new(),
                    },
                );
            }
            "content_block_delta" => {
                if let Some(text) = value["delta"]["thinking"].as_str() {
                    events.push(ProviderEvent::ReasoningDelta { text: text.into() });
                }
                if let Some(text) = value["delta"]["text"].as_str() {
                    events.push(ProviderEvent::TextDelta { text: text.into() });
                }
                if let Some(json) = value["delta"]["partial_json"].as_str() {
                    let index = value["index"].as_u64().unwrap_or(0) as usize;
                    self.anthropic_calls.entry(index).or_default().arguments.push_str(json);
                }
            }
            "content_block_stop" => {
                let index = value["index"].as_u64().unwrap_or(0) as usize;
                if let Some(pending) = self.anthropic_calls.remove(&index) {
                    events.push(ProviderEvent::ToolCall {
                        call: finish_tool_call(pending)?,
                    });
                }
            }
            "message_start" => {
                self.usage.input_tokens = value["message"]["usage"]["input_tokens"]
                    .as_i64()
                    .unwrap_or(0);
                self.usage.cached_tokens = value["message"]["usage"]["cache_read_input_tokens"]
                    .as_i64()
                    .unwrap_or(0);
                self.usage.reported = true;
            }
            "message_delta" => {
                self.usage.output_tokens = value["usage"]["output_tokens"].as_i64().unwrap_or(0);
                self.usage.reported = true;
                events.push(ProviderEvent::Usage {
                    usage: self.usage.clone(),
                });
            }
            _ => {}
        }
        Ok(events)
    }

    fn parse_gemini(&mut self, value: &Value) -> Result<Vec<ProviderEvent>> {
        let mut events = Vec::new();
        for candidate in value["candidates"].as_array().into_iter().flatten() {
            for part in candidate["content"]["parts"].as_array().into_iter().flatten() {
                if let Some(text) = part["text"].as_str() {
                    events.push(if part["thought"] == true {
                        ProviderEvent::ReasoningDelta { text: text.into() }
                    } else {
                        ProviderEvent::TextDelta { text: text.into() }
                    });
                }
                if let Some(call) = part.get("functionCall") {
                    events.push(ProviderEvent::ToolCall {
                        call: ProviderToolCall {
                            id: call["id"]
                                .as_str()
                                .map(str::to_string)
                                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
                            name: call["name"].as_str().unwrap_or_default().into(),
                            arguments: call["args"].clone(),
                        },
                    });
                }
            }
        }
        if let Some(usage) = value.get("usageMetadata") {
            self.usage = TokenUsage {
                input_tokens: usage["promptTokenCount"].as_i64().unwrap_or(0),
                output_tokens: usage["candidatesTokenCount"].as_i64().unwrap_or(0),
                cached_tokens: usage["cachedContentTokenCount"].as_i64().unwrap_or(0),
                reported: true,
            };
            events.push(ProviderEvent::Usage {
                usage: self.usage.clone(),
            });
        }
        Ok(events)
    }

    fn parse_ollama(&mut self, value: &Value) -> Result<Vec<ProviderEvent>> {
        let mut events = Vec::new();
        if let Some(text) = value["message"]["thinking"].as_str().filter(|s| !s.is_empty()) {
            events.push(ProviderEvent::ReasoningDelta { text: text.into() });
        }
        if let Some(text) = value["message"]["content"].as_str() {
            if !text.is_empty() {
                events.push(ProviderEvent::TextDelta { text: text.into() });
            }
        }
        for call in value["message"]["tool_calls"].as_array().into_iter().flatten() {
            events.push(ProviderEvent::ToolCall {
                call: ProviderToolCall {
                    id: call["id"]
                        .as_str()
                        .map(str::to_string)
                        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
                    name: call["function"]["name"].as_str().unwrap_or_default().into(),
                    arguments: call["function"]["arguments"].clone(),
                },
            });
        }
        if value["done"].as_bool().unwrap_or(false) {
            self.usage = TokenUsage {
                input_tokens: value["prompt_eval_count"].as_i64().unwrap_or(0),
                output_tokens: value["eval_count"].as_i64().unwrap_or(0),
                cached_tokens: 0,
                reported: true,
            };
            events.push(ProviderEvent::Usage {
                usage: self.usage.clone(),
            });
        }
        Ok(events)
    }
}

fn anthropic_messages(request: &CompletionRequest) -> Vec<Value> {
    let mut messages: Vec<Value> = Vec::new();
    for message in &request.messages {
        if message.role == "system" {
            continue;
        }
        if message.role == "tool" {
            let result = json!({
                "type": "tool_result",
                "tool_use_id": message.tool_call_id,
                "content": message.content,
            });
            if let Some(last) = messages.last_mut().filter(|last| last["role"] == "user" && last["content"].is_array()) {
                if last["content"].as_array().is_some_and(|parts| parts.iter().all(|part| part["type"] == "tool_result")) {
                    last["content"].as_array_mut().expect("checked array").push(result);
                    continue;
                }
            }
            messages.push(json!({"role": "user", "content": [result]}));
        } else if !message.tool_calls.is_empty() {
            let mut content = Vec::new();
            if !message.content.is_empty() {
                content.push(json!({"type": "text", "text": message.content}));
            }
            content.extend(message.tool_calls.iter().map(|call| json!({
                "type": "tool_use", "id": call.id,
                "name": call.name, "input": call.arguments,
            })));
            messages.push(json!({"role": message.role, "content": content}));
        } else {
            messages.push(json!({"role": message.role, "content": message.content}));
        }
    }
    messages
}

fn gemini_contents(request: &CompletionRequest) -> Vec<Value> {
    let tool_names: BTreeMap<&str, &str> = request.messages.iter()
        .flat_map(|message| &message.tool_calls)
        .map(|call| (call.id.as_str(), call.name.as_str()))
        .collect();
    request.messages.iter().filter(|message| message.role != "system").map(|message| {
        if message.role == "tool" {
            let id = message.tool_call_id.as_deref().unwrap_or_default();
            let name = tool_names.get(id).copied().unwrap_or("tool");
            json!({"role": "user", "parts": [{"functionResponse": {
                "name": name, "response": {"result": message.content}
            }}]})
        } else {
            let role = if message.role == "assistant" { "model" } else { "user" };
            let mut parts = Vec::new();
            if !message.content.is_empty() {
                parts.push(json!({"text": message.content}));
            }
            parts.extend(message.tool_calls.iter().map(|call| json!({
                "functionCall": {"id": call.id, "name": call.name, "args": call.arguments}
            })));
            json!({"role": role, "parts": parts})
        }
    }).collect()
}

fn finish_tool_call(pending: PendingToolCall) -> Result<ProviderToolCall> {
    let arguments = if pending.arguments.trim().is_empty() {
        json!({})
    } else {
        serde_json::from_str(&pending.arguments).map_err(|error| {
            AppError::Unavailable(format!("provider returned invalid tool arguments: {error}"))
        })?
    };
    Ok(ProviderToolCall {
        id: pending.id,
        name: pending.name,
        arguments,
    })
}

fn is_chat_candidate(key: &str, row: &Value) -> bool {
    if key.trim().is_empty() || row["active"] == false {
        return false;
    }
    if let Some(methods) = row["supportedGenerationMethods"].as_array() {
        return methods.iter().any(|method| method == "generateContent");
    }
    if let Some(outputs) = row["architecture"]["output_modalities"].as_array() {
        return outputs.iter().any(|output| output == "text");
    }
    let lower = key.to_ascii_lowercase();
    !["embedding", "whisper", "rerank", "moderation", "dall-e", "tts-", "transcribe"]
        .iter()
        .any(|marker| lower.contains(marker))
}

fn model_from_discovery(
    provider_id: &str,
    kind: ProviderKind,
    key: &str,
    row: &Value,
) -> ModelDescriptor {
    let lower = key.to_ascii_lowercase();
    let context_window = row["context_length"]
        .as_i64()
        .or_else(|| row["context_window"].as_i64())
        .or_else(|| row["inputTokenLimit"].as_i64())
        .or_else(|| infer_context_window(&lower));
    let supports_vision = row["architecture"]["modality"]
        .as_str()
        .map(|value| value.contains("image"))
        .unwrap_or_else(|| {
            lower.contains("vision")
                || lower.contains("gemini")
                || lower.contains("gpt-4o")
                || lower.contains("claude-3")
                || lower.contains("claude-sonnet-4")
        });
    ModelDescriptor {
        id: uuid::Uuid::new_v4().to_string(),
        provider_id: provider_id.into(),
        model_key: key.into(),
        display_name: row["displayName"]
            .as_str()
            .or_else(|| row["display_name"].as_str())
            .or_else(|| row["name"].as_str().filter(|_| row["id"].is_string()))
            .unwrap_or(key)
            .into(),
        context_window,
        max_output_tokens: row["outputTokenLimit"].as_i64().or(Some(8192)),
        supports_tools: match row["supported_parameters"].as_array() {
            Some(params) => params.iter().any(|param| param == "tools"),
            None => true,
        },
        supports_vision,
        enabled: true,
        favorite: false,
        is_local: matches!(kind, ProviderKind::Ollama | ProviderKind::LmStudio),
        input_price_per_mtok: row["pricing"]["prompt"]
            .as_str()
            .and_then(|value| value.parse::<f64>().ok())
            .map(|value| value * 1_000_000.0),
        output_price_per_mtok: row["pricing"]["completion"]
            .as_str()
            .and_then(|value| value.parse::<f64>().ok())
            .map(|value| value * 1_000_000.0),
    }
}

fn infer_context_window(model: &str) -> Option<i64> {
    if model.contains("gemini") || model.contains("claude") {
        Some(200_000)
    } else if model.contains("gpt-4") || model.contains("gpt-5") || model.contains("o3") {
        Some(128_000)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovery_filters_non_chat_models_and_keeps_provider_keys() {
        assert!(!is_chat_candidate("text-embedding-3", &json!({})));
        assert!(!is_chat_candidate("audio", &json!({"active":false})));
        assert!(!is_chat_candidate("image", &json!({"architecture":{"output_modalities":["image"]}})));
        assert!(!is_chat_candidate("embed", &json!({"supportedGenerationMethods":["embedContent"]})));
        let row = json!({"id":"vendor/chat","name":"Vendor Chat","supported_parameters":["temperature"]});
        assert!(is_chat_candidate("vendor/chat", &row));
        let model = model_from_discovery("p", ProviderKind::OpenRouter, "vendor/chat", &row);
        assert_eq!(model.display_name, "Vendor Chat");
        assert_eq!(model.model_key, "vendor/chat");
        assert!(!model.supports_tools);
    }

    #[test]
    fn discovery_preserves_model_identity_and_preferences() {
        let db = crate::storage::Database::open_in_memory().unwrap();
        let config = ProviderConfig {
            id: "local".into(), kind: "ollama".into(), display_name: "Local".into(),
            base_url: Some("http://localhost:11434".into()), enabled: true, is_default: false,
            status: "configured".into(), credential_profile_id: None, has_credential: false,
        };
        db.save_provider(&config, None, || Ok(())).unwrap();
        let model = || model_from_discovery("local", ProviderKind::Ollama, "chat", &json!({}));
        let first = model();
        db.cache_discovered_models(&config, std::slice::from_ref(&first)).unwrap();
        db.update_model_preferences(&first.id, Some(true), Some(false), None, None).unwrap();
        db.cache_discovered_models(&config, &[model()]).unwrap();
        let saved = db.get_model(&first.id).unwrap();
        assert!(saved.favorite && !saved.enabled);
        assert_eq!(db.list_model_providers().unwrap()[0].models.len(), 1);
    }

    #[test]
    fn hosted_providers_use_authenticated_openai_transport() {
        let catalogue = registry::catalogue();
        for (id, url) in [
            ("nvidia", "https://integrate.api.nvidia.com/v1"),
            ("openrouter", "https://openrouter.ai/api/v1"),
            ("groq", "https://api.groq.com/openai/v1"),
        ] {
            let entry = catalogue.iter().find(|item| item.kind == id).unwrap();
            assert!(entry.requires_credentials && !entry.is_local);
            assert_eq!(entry.default_base_url.as_deref(), Some(url));
            let kind = ProviderKind::parse(id).unwrap();
            assert_eq!(kind.as_str(), id);
            assert_eq!(kind.wire_format(), WireFormat::OpenAi);
        }
    }

    #[test]
    fn parses_openai_streamed_tool_call_and_usage() {
        let mut parser = StreamParser::new(WireFormat::OpenAi);
        parser
            .push(r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"read_","arguments":"{\"path\":"}}]}}]}"#)
            .unwrap();
        parser
            .push(r#"{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"file","arguments":"\"a.txt\"}"}}]}}]}"#)
            .unwrap();
        let events = parser
            .push(r#"{"choices":[{"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":12,"completion_tokens":3}}"#)
            .unwrap();
        assert!(events.iter().any(|event| matches!(event, ProviderEvent::ToolCall { call } if call.name == "read_file" && call.arguments["path"] == "a.txt")));
        assert_eq!(parser.usage.input_tokens, 12);
    }

    #[test]
    fn parses_anthropic_partial_json() {
        let mut parser = StreamParser::new(WireFormat::Anthropic);
        parser.push(r#"{"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"toolu_1","name":"list_directory"}}"#).unwrap();
        parser.push(r#"{"type":"content_block_delta","index":0,"delta":{"partial_json":"{\"path\":\"src\"}"}}"#).unwrap();
        let events = parser.push(r#"{"type":"content_block_stop","index":0}"#).unwrap();
        assert!(matches!(&events[0], ProviderEvent::ToolCall { call } if call.arguments["path"] == "src"));
    }

    #[test]
    fn parses_gemini_and_ollama_fixtures() {
        let mut gemini = StreamParser::new(WireFormat::Gemini);
        let events = gemini.push(r#"{"candidates":[{"content":{"parts":[{"text":"Hello"},{"functionCall":{"name":"read_file","args":{"path":"a"}}}]}}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":2}}"#).unwrap();
        assert_eq!(events.len(), 3);
        assert_eq!(gemini.usage.output_tokens, 2);

        let mut ollama = StreamParser::new(WireFormat::Ollama);
        let events = ollama.push(r#"{"message":{"content":"local","tool_calls":[{"function":{"name":"read_file","arguments":{"path":"a"}}}]},"done":true,"prompt_eval_count":8,"eval_count":2}"#).unwrap();
        assert_eq!(events.len(), 3);
        assert!(ollama.usage.reported);
    }

    #[test]
    fn sse_frames_ignore_done_and_comments() {
        let mut input = b": keepalive\ndata: {\"a\":1}\n\ndata: [DONE]\n\n".to_vec();
        assert_eq!(take_frames(&mut input, false), vec!["{\"a\":1}"]);
    }

    #[test]
    fn tool_round_trips_keep_provider_specific_names_and_results() {
        let request = CompletionRequest {
            model: "test".into(),
            system: None,
            max_output_tokens: 100,
            temperature: None,
            tools: Vec::new(),
            messages: vec![
                ChatMessage { role: "assistant".into(), content: String::new(), tool_call_id: None, tool_calls: vec![ProviderToolCall { id: "call-1".into(), name: "read_file".into(), arguments: json!({"path":"a"}) }] },
                ChatMessage { role: "tool".into(), content: "contents".into(), tool_call_id: Some("call-1".into()), tool_calls: Vec::new() },
            ],
        };
        let gemini = gemini_contents(&request);
        assert_eq!(gemini[1]["parts"][0]["functionResponse"]["name"], "read_file");
        let anthropic = anthropic_messages(&request);
        assert_eq!(anthropic[1]["content"][0]["tool_use_id"], "call-1");
    }

    fn test_connection(base_url: String) -> ProviderConnection {
        ProviderConnection {
            config: ProviderConfig {
                id: "provider".into(),
                kind: "nvidia".into(),
                display_name: "Mock Provider".into(),
                base_url: Some(base_url),
                enabled: true,
                is_default: false,
                status: "configured".into(),
                credential_profile_id: None,
                has_credential: true,
            },
            api_key: Some("test-key".into()),
        }
    }

    fn test_request() -> CompletionRequest {
        CompletionRequest {
            model: "vendor/model".into(),
            messages: vec![ChatMessage::user("Merhaba!")],
            system: None,
            tools: Vec::new(),
            max_output_tokens: 256,
            temperature: None,
        }
    }

    async fn read_request_head(stream: &mut tokio::net::TcpStream) -> String {
        use tokio::io::AsyncReadExt;
        let mut buffer = Vec::new();
        let mut chunk = [0_u8; 4096];
        loop {
            let read = match stream.read(&mut chunk).await {
                Ok(0) | Err(_) => break,
                Ok(read) => read,
            };
            buffer.extend_from_slice(&chunk[..read]);
            if let Some(index) = buffer.windows(4).position(|window| window == b"\r\n\r\n") {
                let head = String::from_utf8_lossy(&buffer[..index]).to_string();
                let length = head
                    .lines()
                    .find_map(|line| {
                        let (name, value) = line.split_once(':')?;
                        name.eq_ignore_ascii_case("content-length")
                            .then(|| value.trim().parse::<usize>().ok())?
                    })
                    .unwrap_or(0);
                let expected = index + 4 + length;
                while buffer.len() < expected {
                    match stream.read(&mut chunk).await {
                        Ok(0) | Err(_) => break,
                        Ok(read) => buffer.extend_from_slice(&chunk[..read]),
                    }
                }
                return head;
            }
        }
        String::new()
    }

    #[test]
    fn durations_are_described_in_readable_units() {
        assert_eq!(describe_duration(Duration::from_millis(150)), "150ms");
        assert_eq!(describe_duration(Duration::from_secs(60)), "1m");
        assert_eq!(describe_duration(Duration::from_secs(90)), "90s");
    }

    #[tokio::test]
    async fn silent_provider_times_out_without_retrying() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let requests = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&requests);
        let server = tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                let _ = read_request_head(&mut stream).await;
                counted.fetch_add(1, Ordering::SeqCst);
                // Hold the socket open without sending headers, like a stalled gateway.
                tokio::time::sleep(Duration::from_secs(5)).await;
            }
        });
        let provider = HttpProvider::with_timeouts(
            ProviderKind::Nvidia,
            Duration::from_millis(150),
            Duration::from_millis(150),
        )
        .unwrap();
        let (sender, _receiver) = mpsc::unbounded_channel();
        let started = std::time::Instant::now();
        let error = provider
            .stream_completion(
                &test_connection(format!("http://{address}")),
                test_request(),
                sender,
                CancellationToken::new(),
            )
            .await
            .unwrap_err();
        assert!(matches!(error, AppError::Timeout(_)), "unexpected error: {error:?}");
        assert!(error.to_string().contains("did not return a response"), "{error}");
        assert!(error.to_string().contains("Mock Provider"), "{error}");
        assert!(started.elapsed() < Duration::from_secs(2));
        tokio::time::sleep(Duration::from_millis(50)).await;
        assert_eq!(requests.load(Ordering::SeqCst), 1, "a silent provider must not be retried");
        server.abort();
    }

    #[tokio::test]
    async fn rate_limit_retries_are_capped_and_reported() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use tokio::io::AsyncWriteExt;
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let requests = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&requests);
        let server = tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                let _ = read_request_head(&mut stream).await;
                counted.fetch_add(1, Ordering::SeqCst);
                let body = r#"{"error":{"message":"too many requests"}}"#;
                let response = format!(
                    "HTTP/1.1 429 Too Many Requests\r\nContent-Type: application/json\r\nContent-Length: {}\r\nRetry-After: 0\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        let provider = HttpProvider::with_timeouts(
            ProviderKind::Nvidia,
            Duration::from_millis(500),
            Duration::from_millis(500),
        )
        .unwrap();
        let (sender, _receiver) = mpsc::unbounded_channel();
        let error = provider
            .stream_completion(
                &test_connection(format!("http://{address}")),
                test_request(),
                sender,
                CancellationToken::new(),
            )
            .await
            .unwrap_err();
        assert!(matches!(error, AppError::RateLimited(_)), "unexpected error: {error:?}");
        assert!(error.to_string().contains("too many requests"), "{error}");
        assert_eq!(requests.load(Ordering::SeqCst), PROVIDER_MAX_ATTEMPTS as usize);
        server.abort();
    }

    #[tokio::test]
    async fn server_errors_fail_after_bounded_attempts() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use tokio::io::AsyncWriteExt;
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let requests = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&requests);
        let server = tokio::spawn(async move {
            while let Ok((mut stream, _)) = listener.accept().await {
                let _ = read_request_head(&mut stream).await;
                counted.fetch_add(1, Ordering::SeqCst);
                let body = r#"{"error":{"message":"upstream exploded"}}"#;
                let response = format!(
                    "HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\nContent-Length: {}\r\nRetry-After: 0\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        let provider = HttpProvider::with_timeouts(
            ProviderKind::Nvidia,
            Duration::from_millis(500),
            Duration::from_millis(500),
        )
        .unwrap();
        let (sender, _receiver) = mpsc::unbounded_channel();
        let error = provider
            .stream_completion(
                &test_connection(format!("http://{address}")),
                test_request(),
                sender,
                CancellationToken::new(),
            )
            .await
            .unwrap_err();
        assert!(matches!(error, AppError::Unavailable(_)), "unexpected error: {error:?}");
        assert!(error.to_string().contains("upstream exploded"), "{error}");
        assert_eq!(requests.load(Ordering::SeqCst), PROVIDER_MAX_ATTEMPTS as usize);
        server.abort();
    }

    #[tokio::test]
    async fn streamed_reply_is_parsed_end_to_end() {
        use tokio::io::AsyncWriteExt;
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            if let Ok((mut stream, _)) = listener.accept().await {
                let _ = read_request_head(&mut stream).await;
                let body = concat!(
                    "data: {\"choices\":[{\"delta\":{\"content\":\"Merhaba\"}}]}\n\n",
                    "data: {\"choices\":[],\"usage\":{\"prompt_tokens\":5,\"completion_tokens\":2}}\n\n",
                    "data: [DONE]\n\n"
                );
                let response = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    body.len(),
                    body
                );
                let _ = stream.write_all(response.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        let provider = HttpProvider::with_timeouts(
            ProviderKind::Nvidia,
            Duration::from_millis(500),
            Duration::from_millis(500),
        )
        .unwrap();
        let (sender, mut receiver) = mpsc::unbounded_channel();
        let usage = provider
            .stream_completion(
                &test_connection(format!("http://{address}")),
                test_request(),
                sender,
                CancellationToken::new(),
            )
            .await
            .unwrap();
        assert_eq!(usage.input_tokens, 5);
        assert_eq!(usage.output_tokens, 2);
        let mut events = Vec::new();
        while let Ok(event) = receiver.try_recv() {
            events.push(event);
        }
        assert!(events.iter().any(|event| matches!(event, ProviderEvent::TextDelta { text } if text == "Merhaba")));
        assert!(matches!(events.last(), Some(ProviderEvent::Done)));
        server.await.unwrap();
    }

    #[tokio::test]
    async fn stalled_stream_times_out_and_keeps_partial_reply() {
        use tokio::io::AsyncWriteExt;
        use tokio::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            if let Ok((mut stream, _)) = listener.accept().await {
                let _ = read_request_head(&mut stream).await;
                let chunk = "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n";
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n{}\r\n",
                    chunk.len(),
                    chunk
                );
                let _ = stream.write_all(head.as_bytes()).await;
                let _ = stream.flush().await;
                tokio::time::sleep(Duration::from_secs(5)).await;
            }
        });
        let provider = HttpProvider::with_timeouts(
            ProviderKind::Nvidia,
            Duration::from_millis(500),
            Duration::from_millis(150),
        )
        .unwrap();
        let (sender, mut receiver) = mpsc::unbounded_channel();
        let started = std::time::Instant::now();
        let error = provider
            .stream_completion(
                &test_connection(format!("http://{address}")),
                test_request(),
                sender,
                CancellationToken::new(),
            )
            .await
            .unwrap_err();
        assert!(matches!(error, AppError::Timeout(_)), "unexpected error: {error:?}");
        assert!(error.to_string().contains("stopped streaming"), "{error}");
        assert!(started.elapsed() < Duration::from_secs(2));
        let mut partial = String::new();
        while let Ok(event) = receiver.try_recv() {
            if let ProviderEvent::TextDelta { text } = event {
                partial.push_str(&text);
            }
        }
        assert_eq!(partial, "partial");
        server.abort();
    }
}
