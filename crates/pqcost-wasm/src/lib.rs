//! WebAssembly bindings of `pqcost-core` (plan du palier 1, D1).
//!
//! A thin layer: every function forwards a JSON string to the core and
//! returns its JSON envelope `{"api_version", "ok", "result" | "error"}`.
//! No model logic lives here or in the dashboard.

use wasm_bindgen::prelude::wasm_bindgen;

/// Version of the request and response shapes.
#[wasm_bindgen(js_name = apiVersion)]
pub fn api_version() -> u32 {
    pqcost_core::API_VERSION
}

/// Runs the whole model on one scenario (FR-01 to FR-04).
#[wasm_bindgen]
pub fn evaluate(request: &str) -> String {
    pqcost_core::evaluate_json(request)
}

/// Account migration cost (FR-07).
#[wasm_bindgen]
pub fn migration(request: &str) -> String {
    pqcost_core::migration_json(request)
}

/// Real Solana transactions replayed under other signatures (FR-42).
#[wasm_bindgen]
pub fn replay(request: &str) -> String {
    pqcost_core::replay_json(request)
}

/// Gaps between model and measurement (FR-31).
#[wasm_bindgen]
pub fn validation(request: &str) -> String {
    pqcost_core::validation_json(request)
}

/// Measured aggregates next to the model's sizes (RQ3).
#[wasm_bindgen]
pub fn aggregation_validation(request: &str) -> String {
    pqcost_core::aggregation_validation_json(request)
}

/// All parameters with their provenance.
#[wasm_bindgen]
pub fn catalog() -> String {
    pqcost_core::catalog_json()
}

/// State of the protocols, with evaluated showcases (FR-15 to FR-18).
#[wasm_bindgen]
pub fn state() -> String {
    pqcost_core::state_json()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bindings_forward_to_the_core() {
        assert_eq!(api_version(), 1);
        assert!(catalog().contains("\"ok\":true"));
        assert!(state().contains("\"ok\":true"));
        assert!(evaluate("{}").contains("\"ok\":false"));
        assert!(migration("{}").contains("\"ok\":false"));
        assert!(replay("{}").contains("\"ok\":false"));
        assert!(validation("{}").contains("\"ok\":false"));
        assert!(aggregation_validation("{}").contains("\"ok\":false"));
    }
}
