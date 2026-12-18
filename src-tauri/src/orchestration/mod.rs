//! Multi-agent orchestration contracts (§32.22).
//!
//! Phase 1 defines the coordination vocabulary and provides **no scheduler**.
//! `Orchestrator::start` refuses explicitly, which is what lets the UI present
//! an honest "not available yet" state instead of a progress bar that lies.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, Result};

pub mod budget;
pub mod scheduler;

pub use budget::{BudgetPolicy, BudgetState};
pub use scheduler::{ScheduleDecision, Scheduler};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum OrchestrationStrategy {
    /// One coordinator delegates to workers.
    Supervisor,
    /// Agents work the same queue independently.
    Parallel,
    /// Strictly ordered hand-off between agents.
    Sequential,
    /// Producer → reviewer → producer loop.
    Review,
    /// Coordinator chooses the next agent at runtime.
    Dynamic,
}

impl OrchestrationStrategy {
    pub fn as_str(&self) -> &'static str {
        match self {
            OrchestrationStrategy::Supervisor => "supervisor",
            OrchestrationStrategy::Parallel => "parallel",
            OrchestrationStrategy::Sequential => "sequential",
            OrchestrationStrategy::Review => "review",
            OrchestrationStrategy::Dynamic => "dynamic",
        }
    }

    pub fn parse(value: &str) -> Self {
        match value {
            "parallel" => OrchestrationStrategy::Parallel,
            "sequential" => OrchestrationStrategy::Sequential,
            "review" => OrchestrationStrategy::Review,
            "dynamic" => OrchestrationStrategy::Dynamic,
            _ => OrchestrationStrategy::Supervisor,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrchestrationRequest {
    pub conversation_id: String,
    pub workspace_id: Option<String>,
    pub team_id: Option<String>,
    pub goal: String,
    pub strategy: OrchestrationStrategy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    pub id: String,
    pub status: String,
    pub goal: Option<String>,
    pub strategy: String,
    pub spent_tokens: i64,
    pub spent_usd: f64,
}

pub trait Orchestrator: Send + Sync {
    fn start(&self, request: OrchestrationRequest) -> Result<String> {
        let _ = request;
        Err(AppError::NotImplemented(
            "multi-agent orchestration arrives in a later phase".into(),
        ))
    }

    fn cancel(&self, run_id: &str) -> Result<()> {
        Err(AppError::NotImplemented(format!(
            "no orchestration run '{run_id}' exists yet"
        )))
    }
}

pub struct UnavailableOrchestrator;

impl Orchestrator for UnavailableOrchestrator {}

/// Lists runs for the Orchestration panel (empty until the phase lands).
pub fn list_runs(db: &crate::storage::Database) -> Result<Vec<RunSummary>> {
    let conn = db.raw_lock();
    let mut stmt = conn.prepare(
        "SELECT id, status, goal, strategy, spent_tokens, spent_usd FROM orchestration_runs \
         ORDER BY created_at DESC LIMIT 100",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RunSummary {
            id: r.get("id")?,
            status: r.get("status")?,
            goal: r.get("goal")?,
            strategy: r.get("strategy")?,
            spent_tokens: r.get("spent_tokens")?,
            spent_usd: r.get("spent_usd")?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}
