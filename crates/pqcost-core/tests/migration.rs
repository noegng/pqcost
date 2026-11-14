#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Account migration scenarios (FR-07). Expected values were computed by hand
//! from PRD §7 and `params/` (see each file's `comment`).

use std::fs;
use std::path::Path;

use serde_json::Value;

#[test]
fn migration_scenarios_match_hand_computed_values() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/migration");
    let mut files: Vec<_> = fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .collect();
    files.sort();
    assert_eq!(files.len(), 2);

    for file in files {
        let scenario: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
        let name = scenario["name"].as_str().unwrap();
        let out: Value = serde_json::from_str(&pqcost_core::migration_json(
            &scenario["request"].to_string(),
        ))
        .unwrap();
        assert_eq!(out["ok"], true, "{name}: {out}");
        let expect = scenario["expect"].as_object().unwrap();
        for (pointer, want) in expect {
            let got = out["result"]
                .pointer(pointer)
                .unwrap_or_else(|| panic!("{name}: no value at {pointer}"));
            assert_eq!(got, want, "{name}: {pointer}");
        }
    }
}
