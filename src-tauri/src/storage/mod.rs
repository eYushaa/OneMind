//! Persistence layer.
//!
//! OneMind uses `rusqlite` with the `bundled` feature so the shipped binary has
//! no external SQLite dependency and Windows machines never need a system
//! library. The database runs in WAL mode with `synchronous = NORMAL`, which is
//! the standard local-first tradeoff (durable against process crashes, fast).

pub mod database;
pub mod migrations;
pub mod models;
pub mod runtime;

pub use database::Database;
