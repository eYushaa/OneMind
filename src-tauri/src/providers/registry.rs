//! Static provider catalogue. Pure data so the frontend can render the settings
//! picker without a round trip.

use super::ProviderDescriptor;

/// `(kind, display name, is_local)`.
pub const PROVIDER_KINDS: &[(&str, &str, bool)] = &[
    ("anthropic", "Anthropic", false),
    ("openai", "OpenAI", false),
    ("nvidia", "NVIDIA NIM", false),
    ("openrouter", "OpenRouter", false),
    ("groq", "Groq", false),
    ("openai-compatible", "OpenAI-compatible endpoint", false),
    ("google", "Google Gemini", false),
    ("azure-openai", "Azure OpenAI", false),
    ("bedrock", "Amazon Bedrock", false),
    ("ollama", "Ollama (local)", true),
    ("lm-studio", "LM Studio (local)", true),
    ("custom", "Custom", false),
];

pub fn catalogue() -> Vec<ProviderDescriptor> {
    PROVIDER_KINDS
        .iter()
        .map(|(kind, name, is_local)| {
            let parsed = super::ProviderKind::parse(kind).ok();
            ProviderDescriptor {
                kind: (*kind).to_string(),
                display_name: (*name).to_string(),
                requires_credentials: parsed
                    .map(|k| k.requires_credentials())
                    .unwrap_or(false),
                default_base_url: parsed
                    .and_then(|k| k.default_base_url())
                    .map(|s| s.to_string()),
                is_local: *is_local,
            }
        })
        .collect()
}
