//! Budget policy arithmetic for orchestration runs.
//!
//! Pure calculation — Phase 1 computes over zero usage, which is the honest
//! value before any provider calls can happen.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetPolicy {
    pub max_tokens: Option<i64>,
    pub max_usd: Option<f64>,
    /// Fraction of the budget at which to warn (0–1).
    pub warn_at: f64,
}

impl Default for BudgetPolicy {
    fn default() -> Self {
        Self {
            max_tokens: None,
            max_usd: None,
            warn_at: 0.8,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BudgetState {
    pub spent_tokens: i64,
    pub spent_usd: f64,
    pub reserved_tokens: i64,
    pub reserved_usd: f64,
}

impl Default for BudgetState {
    fn default() -> Self {
        Self {
            spent_tokens: 0,
            spent_usd: 0.0,
            reserved_tokens: 0,
            reserved_usd: 0.0,
        }
    }
}

impl BudgetPolicy {
    /// Remaining headroom in tokens, or `None` when unlimited.
    pub fn remaining_tokens(&self, state: &BudgetState) -> Option<i64> {
        self.max_tokens
            .map(|max| (max - state.spent_tokens - state.reserved_tokens).max(0))
    }

    pub fn remaining_usd(&self, state: &BudgetState) -> Option<f64> {
        self.max_usd
            .map(|max| (max - state.spent_usd - state.reserved_usd).max(0.0))
    }

    pub fn is_exhausted(&self, state: &BudgetState) -> bool {
        if let Some(remaining) = self.remaining_tokens(state) {
            if remaining <= 0 {
                return true;
            }
        }
        if let Some(remaining) = self.remaining_usd(state) {
            if remaining <= 0.0 {
                return true;
            }
        }
        false
    }

    /// Whether a new reservation fits inside the remaining budget.
    pub fn can_reserve(&self, state: &BudgetState, tokens: i64, usd: f64) -> bool {
        let tokens_ok = self
            .max_tokens
            .map(|_| self.remaining_tokens(state).unwrap_or(i64::MAX) >= tokens)
            .unwrap_or(true);
        let usd_ok = self
            .max_usd
            .map(|_| self.remaining_usd(state).unwrap_or(f64::MAX) >= usd)
            .unwrap_or(true);
        tokens_ok && usd_ok
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unlimited_budget_never_exhausts() {
        let policy = BudgetPolicy::default();
        assert!(!policy.is_exhausted(&BudgetState::default()));
        assert!(policy.can_reserve(&BudgetState::default(), 1_000_000, 99.0));
    }

    #[test]
    fn token_budget_is_enforced() {
        let policy = BudgetPolicy {
            max_tokens: Some(1000),
            ..Default::default()
        };
        let state = BudgetState {
            spent_tokens: 900,
            ..Default::default()
        };
        assert_eq!(policy.remaining_tokens(&state), Some(100));
        assert!(!policy.can_reserve(&state, 200, 0.0));
        assert!(policy.can_reserve(&state, 50, 0.0));
        let exhausted = BudgetState {
            spent_tokens: 1000,
            ..Default::default()
        };
        assert!(policy.is_exhausted(&exhausted));
    }
}
