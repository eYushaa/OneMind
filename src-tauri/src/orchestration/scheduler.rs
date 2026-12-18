//! Task scheduling policy.
//!
//! Real, testable scheduling logic that the orchestration phase will drive.
//! Phase 1 exercises it against an empty task list, which is honest: nothing
//! is scheduled because no tasks exist.

use serde::{Deserialize, Serialize};

use super::budget::{BudgetPolicy, BudgetState};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TaskState {
    Pending,
    Ready,
    Running,
    Blocked,
    Done,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulableTask {
    pub id: String,
    pub state: TaskState,
    pub priority: i64,
    pub depends_on: Vec<String>,
    pub attempt_count: i64,
    pub max_attempts: i64,
    pub estimated_tokens: i64,
    pub estimated_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "decision")]
pub enum ScheduleDecision {
    /// Start these task ids; at most `max_parallelism` of them.
    Start { task_ids: Vec<String> },
    /// Nothing can run: all pending tasks are blocked or exhausted.
    Wait { reason: String },
    /// Every task is finished.
    Complete,
}

pub struct Scheduler {
    pub max_parallelism: usize,
}

impl Default for Scheduler {
    fn default() -> Self {
        Self {
            max_parallelism: 2,
        }
    }
}

impl Scheduler {
    /// Tasks are runnable when their dependencies are `Done`, they have budget
    /// left, and they have not exhausted their attempts.
    pub fn runnable<'a>(&self, tasks: &'a [SchedulableTask]) -> Vec<&'a SchedulableTask> {
        let done: std::collections::HashSet<&str> = tasks
            .iter()
            .filter(|t| t.state == TaskState::Done)
            .map(|t| t.id.as_str())
            .collect();
        tasks
            .iter()
            .filter(|t| matches!(t.state, TaskState::Pending | TaskState::Ready))
            .filter(|t| t.attempt_count < t.max_attempts)
            .filter(|t| t.depends_on.iter().all(|d| done.contains(d.as_str())))
            .collect()
    }

    pub fn decide(
        &self,
        tasks: &[SchedulableTask],
        running: usize,
        budget: &BudgetPolicy,
        state: &BudgetState,
    ) -> ScheduleDecision {
        if !tasks.is_empty()
            && tasks
                .iter()
                .all(|t| matches!(t.state, TaskState::Done | TaskState::Failed))
        {
            return ScheduleDecision::Complete;
        }
        if budget.is_exhausted(state) {
            return ScheduleDecision::Wait {
                reason: "budget exhausted".to_string(),
            };
        }
        let free_slots = self.max_parallelism.saturating_sub(running);
        if free_slots == 0 {
            return ScheduleDecision::Wait {
                reason: "all agent slots are busy".to_string(),
            };
        }

        let mut runnable = self.runnable(tasks);
        // Highest priority first; `Reverse` keeps the intent obvious.
        runnable.sort_by_key(|task| std::cmp::Reverse(task.priority));

        let mut task_ids = Vec::new();
        let mut tokens = state.spent_tokens + state.reserved_tokens;
        let mut usd = state.spent_usd + state.reserved_usd;
        for task in runnable.into_iter().take(free_slots) {
            let would_tokens = tokens + task.estimated_tokens;
            let would_usd = usd + task.estimated_usd;
            let fits = budget
                .max_tokens
                .map(|max| would_tokens <= max)
                .unwrap_or(true)
                && budget.max_usd.map(|max| would_usd <= max).unwrap_or(true);
            if !fits {
                break;
            }
            tokens = would_tokens;
            usd = would_usd;
            task_ids.push(task.id.clone());
        }

        if task_ids.is_empty() {
            ScheduleDecision::Wait {
                reason: "no task is currently runnable".to_string(),
            }
        } else {
            ScheduleDecision::Start { task_ids }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(id: &str, deps: &[&str]) -> SchedulableTask {
        SchedulableTask {
            id: id.to_string(),
            state: TaskState::Pending,
            priority: 0,
            depends_on: deps.iter().map(|s| s.to_string()).collect(),
            attempt_count: 0,
            max_attempts: 3,
            estimated_tokens: 100,
            estimated_usd: 0.01,
        }
    }

    #[test]
    fn dependencies_gate_execution() {
        let scheduler = Scheduler { max_parallelism: 4 };
        let mut a = task("a", &[]);
        a.state = TaskState::Done;
        let tasks = vec![a, task("b", &["a"]), task("c", &["b"])];
        let decision = scheduler.decide(
            &tasks,
            0,
            &BudgetPolicy::default(),
            &BudgetState::default(),
        );
        match decision {
            ScheduleDecision::Start { task_ids } => assert_eq!(task_ids, vec!["b".to_string()]),
            other => panic!("unexpected decision: {other:?}"),
        }
    }

    #[test]
    fn parallelism_and_budget_are_respected() {
        let scheduler = Scheduler { max_parallelism: 2 };
        let tasks = vec![task("a", &[]), task("b", &[]), task("c", &[])];
        let decision = scheduler.decide(
            &tasks,
            1,
            &BudgetPolicy::default(),
            &BudgetState::default(),
        );
        match decision {
            ScheduleDecision::Start { task_ids } => assert_eq!(task_ids.len(), 1),
            other => panic!("unexpected decision: {other:?}"),
        }

        let budget = BudgetPolicy {
            max_tokens: Some(50),
            ..Default::default()
        };
        let exhausted = Scheduler { max_parallelism: 2 }.decide(
            &tasks,
            0,
            &budget,
            &BudgetState {
                spent_tokens: 100,
                ..Default::default()
            },
        );
        assert!(matches!(exhausted, ScheduleDecision::Wait { .. }));
    }

    #[test]
    fn all_done_reports_complete() {
        let scheduler = Scheduler::default();
        let mut a = task("a", &[]);
        a.state = TaskState::Done;
        assert!(matches!(
            scheduler.decide(&[a], 0, &BudgetPolicy::default(), &BudgetState::default()),
            ScheduleDecision::Complete
        ));
    }
}
