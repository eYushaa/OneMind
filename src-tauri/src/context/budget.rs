//! Token budget arithmetic for the Context panel.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContextBudget {
    /// Full model context window.
    pub window_tokens: i64,
    /// Tokens reserved for the model's own output.
    pub reserved_output_tokens: i64,
    /// Tokens the app itself always injects (system prompt, AGENTS.md).
    pub reserved_system_tokens: i64,
}

impl Default for ContextBudget {
    fn default() -> Self {
        Self {
            window_tokens: 128_000,
            reserved_output_tokens: 8_000,
            reserved_system_tokens: 2_000,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetReport {
    pub window_tokens: i64,
    pub available_tokens: i64,
    pub used_tokens: i64,
    /// 0.0 – 1.0, clamped.
    pub utilization: f64,
    pub over_budget: bool,
}

impl ContextBudget {
    pub fn available(&self) -> i64 {
        (self.window_tokens - self.reserved_output_tokens - self.reserved_system_tokens).max(0)
    }

    pub fn report(&self, used_tokens: i64) -> BudgetReport {
        let available = self.available();
        let utilization = if available <= 0 {
            1.0
        } else {
            (used_tokens as f64 / available as f64).clamp(0.0, 1.0)
        };
        BudgetReport {
            window_tokens: self.window_tokens,
            available_tokens: available,
            used_tokens,
            utilization,
            over_budget: used_tokens > available,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budget_reports_utilization() {
        let budget = ContextBudget::default();
        let report = budget.report(60_000);
        assert!(report.utilization > 0.4 && report.utilization < 0.6);
        assert!(!report.over_budget);
        assert!(budget.report(999_999).over_budget);
    }
}
