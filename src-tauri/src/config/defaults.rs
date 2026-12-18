//! Default values for every persisted setting.
//!
//! Adding a setting means: add it here, add its TS type in
//! `src/shared/settings.ts`, and reference the same dotted key in
//! `src/stores/settings.ts`. Keys are the storage contract.

/// `(dotted key, default JSON value)`.
pub const DEFAULTS: &[(&str, &str)] = &[
    // Appearance (§3 / §24)
    ("appearance.theme", r#""system""#),
    ("appearance.accent", r#""terracotta""#),
    ("appearance.customAccent", "null"),
    ("appearance.density", r#""comfortable""#),
    ("appearance.fontSize", r#""medium""#),
    ("appearance.reducedMotion", r#""system""#),
    ("appearance.sidebarGrouping", r#""date""#),
    ("appearance.showLineNumbers", "true"),
    ("appearance.codeFontLigatures", "false"),
    // Layout / window state
    ("layout.sidebarCollapsed", "false"),
    ("layout.inspectionPanelOpen", "false"),
    ("layout.inspectionPanelTab", r#""files""#),
    ("layout.inspectionPanelWidth", "420"),
    ("layout.statusBarVisible", "true"),
    // Behaviour (§24)
    ("behavior.sendOnEnter", "true"),
    ("behavior.autoTitleConversations", "true"),
    ("behavior.confirmDestructiveActions", "true"),
    ("behavior.restoreLastConversation", "true"),
    ("behavior.streamResponses", "true"),
    // Memory (§24 memory section; initialisation only in Phase 1)
    ("memory.enabled", "false"),
    ("memory.initialized", "false"),
    ("memory.scope", r#""workspace""#),
    ("memory.autoIndex", "true"),
    ("memory.maxDocuments", "2000"),
    // Providers (Phase 2 executes against these; Phase 1 stores the shape)
    ("providers.selectedProviderId", "null"),
    ("providers.selectedModelId", "null"),
    ("providers.configurations", "[]"),
    ("providers.defaultProviderId", "null"),
    // Permissions (§24)
    ("permissions.profile", r#""ask""#),
    ("permissions.autoApproveReads", "true"),
    ("permissions.autoApproveWritesInWorkspace", "false"),
    ("permissions.autoApproveCommands", "false"),
    ("permissions.networkAccess", r#""ask""#),
    ("permissions.workspaceTrust", "[]"),
    // Agent defaults (§24 / §32)
    ("agent.defaultMode", r#""agent""#),
    ("agent.maxIterations", "25"),
    ("agent.maxTokens", "200000"),
    ("agent.maxSeconds", "1800"),
    ("agent.team", "[]"),
    ("agent.maxParallelAgents", "2"),
    ("models.roleAssignments", "{\"main\":null,\"planning\":null,\"summarization\":null,\"memory\":null,\"review\":null}"),
    ("agent.includeAgentsMd", "true"),
    ("agent.autoCompactContext", "true"),
    // Editor / terminal / browser (§24 sections, shells only in Phase 1)
    ("editor.tabSize", "2"),
    ("editor.wordWrap", "true"),
    ("editor.autoSave", "false"),
    ("editor.formatOnSave", "false"),
    ("terminal.shell", r#"""#),
    ("terminal.fontSize", "13"),
    ("terminal.scrollback", "5000"),
    ("browser.homeUrl", r#""about:blank""#),
    // Advanced
    ("advanced.telemetry", "false"),
    ("advanced.experimentalFeatures", "false"),
    ("advanced.logLevel", r#""info""#),
    ("advanced.autoUpdate", "false"),
    // Onboarding (§25)
    ("onboarding.completed", "false"),
    ("onboarding.completedAt", "null"),
    ("onboarding.appearance", "null"),
    ("onboarding.provider", "null"),
    ("onboarding.workspace", "null"),
    ("onboarding.permissions", "null"),
    ("onboarding.memory", "null"),
];

pub fn default_json_for(key: &str) -> Option<&'static str> {
    DEFAULTS
        .iter()
        .find(|(k, _)| *k == key)
        .map(|(_, v)| *v)
}
