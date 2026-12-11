//! State of the protocols (PRD FR-15 to FR-18): the structured source of the
//! dashboard's home page, `params/protocol_state.toml`.
//!
//! Each measure is dated, sourced and labelled `read` or `to_verify`. Numbers
//! never live in this file: a measure points to `showcase`s, which are frozen
//! requests of the model. Loading the state evaluates every showcase, so a
//! showcase that the model cannot run is refused here, not in the UI.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::api::{API_VERSION, MigrationRequest, Request, evaluate, evaluate_migration};
use crate::error::{Error, Result};
use crate::params::ParamSet;
use crate::provenance::is_iso_date;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    Production,
    Implemented,
    Proposed,
    Research,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Surface {
    Accounts,
    Propagation,
    Consensus,
    Programs,
    Standards,
}

/// `read`: checked in the primary source; `to_verify`: secondary source.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ClaimStatus {
    Read,
    ToVerify,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SourceRef {
    pub label: String,
    /// English label, when the French one carries words to translate.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label_en: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Measure {
    pub id: String,
    pub chain: String,
    pub surface: Surface,
    pub level: Level,
    pub title: String,
    pub title_en: String,
    pub summary: String,
    pub summary_en: String,
    /// The observed fact in plain words, for a reader new to the subject:
    /// shown before the measure's name where the page answers "what is live".
    /// Given in both languages or not at all.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lead_en: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since: Option<String>,
    pub status: ClaimStatus,
    pub retrieved: String,
    pub sources: Vec<SourceRef>,
    #[serde(default)]
    pub showcases: Vec<String>,
    /// A surface identified as exposed with no measure found: shown as a gap,
    /// never counted as a level reached.
    #[serde(default)]
    pub gap: bool,
}

/// `done`: happened at `date`; `target`: a date announced for the future.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    Done,
    Target,
}

/// A dated step of the timeline: an announcement, an activation or an
/// announced deadline. Same source discipline as a [`Measure`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Event {
    /// `YYYY-MM-DD`, `YYYY-MM` or `YYYY`: the precision of the source.
    pub date: String,
    pub kind: EventKind,
    pub chain: String,
    pub title: String,
    pub title_en: String,
    /// Who carries an announced deadline (required for a `target`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor: Option<String>,
    /// What must be observed for a deadline to count as met, in both
    /// languages (required for a `target`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done_when: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done_when_en: Option<String>,
    pub status: ClaimStatus,
    pub retrieved: String,
    pub sources: Vec<SourceRef>,
    /// Ids of the measures this step concerns.
    #[serde(default)]
    pub measures: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ShowcaseKind {
    /// A [`Request`] of `evaluate`.
    Evaluate,
    /// A `MigrationInput` of the migration model.
    Migration,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Variant {
    pub label: String,
    pub label_en: String,
    /// The full request, ready to be sent again to the matching entry point.
    pub request: Value,
    pub result: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Showcase {
    pub id: String,
    pub kind: ShowcaseKind,
    pub title: String,
    pub title_en: String,
    pub question: String,
    pub question_en: String,
    /// JSON pointers into `result`, resolved in every variant.
    pub highlight: Vec<String>,
    pub variants: Vec<Variant>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Meta {
    pub retrieved: String,
    pub survey: String,
}

/// One sentence of the dated summary, with the measures that ground it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sentence {
    pub text: String,
    pub text_en: String,
    pub measures: Vec<String>,
}

/// The dated summary that opens the home page: a question across networks
/// and the sentences that answer it, each tied to its measures. The next
/// steps are not written here: they are the soonest announced deadlines.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Synthesis {
    pub question: String,
    pub question_en: String,
    #[serde(rename(deserialize = "sentence"))]
    pub sentences: Vec<Sentence>,
}

/// Where a pqcost experiment stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StepStatus {
    /// Measures published, with their run conditions.
    Available,
    /// Accepted by the author, not started.
    Planned,
    /// A question kept for later, not yet arbitrated.
    Open,
}

/// A next experiment of pqcost itself, as opposed to a network's deadline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub id: String,
    pub question: String,
    pub question_en: String,
    pub status: StepStatus,
    /// Expected date, when there is one: `YYYY-MM-DD`, `YYYY-MM` or `YYYY`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    /// Plans and journal entries that document the step.
    pub refs: Vec<SourceRef>,
    /// The day the author last confirmed the status; absent until then.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reviewed: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ProtocolState {
    pub meta: Meta,
    pub synthesis: Synthesis,
    pub measures: Vec<Measure>,
    /// Sorted by date, oldest first.
    pub events: Vec<Event>,
    pub steps: Vec<Step>,
    pub showcases: BTreeMap<String, Showcase>,
}

// ---- raw file shapes -------------------------------------------------------

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawState {
    meta: Meta,
    synthesis: Synthesis,
    measure: Vec<Measure>,
    #[serde(default)]
    event: Vec<Event>,
    #[serde(default)]
    step: Vec<Step>,
    #[serde(default)]
    showcase: BTreeMap<String, RawShowcase>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawShowcase {
    kind: ShowcaseKind,
    title: String,
    title_en: String,
    question: String,
    question_en: String,
    highlight: Vec<String>,
    base: Map<String, Value>,
    variant: Vec<RawVariant>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawVariant {
    label: String,
    label_en: String,
    replace: Map<String, Value>,
}

fn invalid(id: &str, reason: impl Into<String>) -> Error {
    Error::StateInvalid {
        id: id.to_owned(),
        reason: reason.into(),
    }
}

fn blank(s: &str) -> bool {
    s.trim().is_empty()
}

/// `YYYY-MM-DD` or `YYYY-MM`.
fn is_month_or_date(s: &str) -> bool {
    is_iso_date(s) || (s.len() == 7 && is_iso_date(&format!("{s}-01")))
}

/// `YYYY-MM-DD`, `YYYY-MM` or `YYYY`.
fn is_dated(s: &str) -> bool {
    is_month_or_date(s) || (s.len() == 4 && is_iso_date(&format!("{s}-01-01")))
}

/// Both texts given and not blank, or neither.
fn paired(fr: &Option<String>, en: &Option<String>) -> Option<bool> {
    match (fr, en) {
        (None, None) => Some(false),
        (Some(fr), Some(en)) if !blank(fr) && !blank(en) => Some(true),
        _ => None,
    }
}

fn check_measure(m: &Measure) -> Result<()> {
    let id = m.id.as_str();
    if [
        id,
        &m.chain,
        &m.title,
        &m.title_en,
        &m.summary,
        &m.summary_en,
    ]
    .iter()
    .any(|s| blank(s))
    {
        return Err(invalid(
            id,
            "id, chain, title, title_en, summary and summary_en must not be empty",
        ));
    }
    if paired(&m.lead, &m.lead_en).is_none() {
        return Err(invalid(
            id,
            "lead and lead_en go together and must not be empty",
        ));
    }
    if !is_iso_date(&m.retrieved) {
        return Err(invalid(id, "`retrieved` must be a YYYY-MM-DD date"));
    }
    if let Some(since) = &m.since
        && !is_month_or_date(since)
    {
        return Err(invalid(id, "`since` must be YYYY-MM-DD or YYYY-MM"));
    }
    check_sources(id, m.status, &m.sources)?;
    if m.gap && m.level != Level::Research {
        return Err(invalid(id, "a gap is recorded at level `research`"));
    }
    Ok(())
}

fn check_sources(id: &str, status: ClaimStatus, sources: &[SourceRef]) -> Result<()> {
    if sources.is_empty() {
        return Err(invalid(id, "at least one source is required"));
    }
    for s in sources {
        if blank(&s.label) || s.label_en.as_deref().is_some_and(blank) {
            return Err(invalid(
                id,
                "a source label (and label_en, when given) must not be empty",
            ));
        }
        if let Some(url) = &s.url
            && !url.starts_with("https://")
        {
            return Err(invalid(id, "source URLs must use https"));
        }
    }
    if status == ClaimStatus::Read && sources.iter().all(|s| s.url.is_none()) {
        return Err(invalid(
            id,
            "a `read` claim needs a source with a URL; use `to_verify` otherwise",
        ));
    }
    Ok(())
}

/// `survey`: the survey date (`meta.retrieved`). A step taken is dated on or
/// before it, an announced deadline after it.
fn check_event(e: &Event, measures: &BTreeSet<&str>, survey: &str) -> Result<()> {
    let id = format!("event {} {}", e.date, e.chain);
    if blank(&e.chain) || blank(&e.title) || blank(&e.title_en) {
        return Err(invalid(&id, "chain, title and title_en must not be empty"));
    }
    if !is_dated(&e.date) {
        return Err(invalid(&id, "`date` must be YYYY-MM-DD, YYYY-MM or YYYY"));
    }
    let done_when = paired(&e.done_when, &e.done_when_en).ok_or_else(|| {
        invalid(
            &id,
            "done_when and done_when_en go together and must not be empty",
        )
    })?;
    if e.actor.as_deref().is_some_and(blank) {
        return Err(invalid(&id, "`actor` must not be empty"));
    }
    if e.kind == EventKind::Target && (e.actor.is_none() || !done_when) {
        return Err(invalid(
            &id,
            "a `target` names its `actor` and its `done_when`",
        ));
    }
    if !is_iso_date(&e.retrieved) {
        return Err(invalid(&id, "`retrieved` must be a YYYY-MM-DD date"));
    }
    check_sources(&id, e.status, &e.sources)?;
    // `YYYY` and `YYYY-MM` sort before the days they contain, so a deadline
    // must lie in a later year or month than the survey.
    match e.kind {
        EventKind::Done if e.date.as_str() > survey => {
            return Err(invalid(
                &id,
                "a `done` step cannot be after the survey date",
            ));
        }
        EventKind::Target if e.date.as_str() <= survey => {
            return Err(invalid(&id, "a `target` must be after the survey date"));
        }
        _ => {}
    }
    if let Some(m) = e.measures.iter().find(|m| !measures.contains(m.as_str())) {
        return Err(invalid(&id, format!("unknown measure `{m}`")));
    }
    Ok(())
}

fn check_synthesis(s: &Synthesis, measures: &BTreeSet<&str>) -> Result<()> {
    if [&s.question, &s.question_en].iter().any(|t| blank(t)) {
        return Err(invalid(
            "synthesis",
            "question and question_en must not be empty",
        ));
    }
    if s.sentences.is_empty() {
        return Err(invalid("synthesis", "at least one sentence is required"));
    }
    for x in &s.sentences {
        if blank(&x.text) || blank(&x.text_en) {
            return Err(invalid(
                "synthesis",
                "a sentence and its English version must not be empty",
            ));
        }
        if x.measures.is_empty() {
            return Err(invalid(
                "synthesis",
                "each sentence cites at least one measure",
            ));
        }
        if let Some(m) = x.measures.iter().find(|m| !measures.contains(m.as_str())) {
            return Err(invalid("synthesis", format!("unknown measure `{m}`")));
        }
    }
    Ok(())
}

fn check_step(s: &Step) -> Result<()> {
    let id = s.id.as_str();
    if [id, &s.question, &s.question_en].iter().any(|t| blank(t)) {
        return Err(invalid(
            id,
            "id, question and question_en must not be empty",
        ));
    }
    if s.date.as_deref().is_some_and(|d| !is_dated(d)) {
        return Err(invalid(id, "`date` must be YYYY-MM-DD, YYYY-MM or YYYY"));
    }
    if s.reviewed.as_deref().is_some_and(|d| !is_iso_date(d)) {
        return Err(invalid(id, "`reviewed` must be a YYYY-MM-DD date"));
    }
    // A step is documented in the repository: every reference has a URL.
    check_sources(id, ClaimStatus::Read, &s.refs)?;
    if s.refs.iter().any(|r| r.url.is_none()) {
        return Err(invalid(id, "every reference of a step needs a URL"));
    }
    Ok(())
}

fn build_request(
    id: &str,
    kind: ShowcaseKind,
    base: &Map<String, Value>,
    v: &RawVariant,
) -> Result<Value> {
    let mut body = base.clone();
    for (key, value) in &v.replace {
        if !body.contains_key(key) {
            return Err(invalid(
                id,
                format!("variant `{}` replaces `{key}`, absent from `base`", v.label),
            ));
        }
        body.insert(key.clone(), value.clone());
    }
    let mut request = Map::new();
    request.insert("api_version".into(), Value::from(API_VERSION));
    match kind {
        ShowcaseKind::Evaluate => request.extend(body),
        ShowcaseKind::Migration => {
            request.insert("migration".into(), Value::Object(body));
        }
    }
    Ok(Value::Object(request))
}

fn run(params: &ParamSet, kind: ShowcaseKind, request: &Value) -> Result<Value> {
    let to_value = |r: std::result::Result<Value, serde_json::Error>| {
        r.map_err(|e| Error::Request(e.to_string()))
    };
    match kind {
        ShowcaseKind::Evaluate => {
            let req: Request = serde_json::from_value(request.clone())
                .map_err(|e| Error::Request(e.to_string()))?;
            to_value(serde_json::to_value(evaluate(params, &req)?))
        }
        ShowcaseKind::Migration => {
            let req: MigrationRequest = serde_json::from_value(request.clone())
                .map_err(|e| Error::Request(e.to_string()))?;
            to_value(serde_json::to_value(evaluate_migration(params, &req)?))
        }
    }
}

fn load_showcase(params: &ParamSet, id: &str, raw: RawShowcase) -> Result<Showcase> {
    if [&raw.title, &raw.title_en, &raw.question, &raw.question_en]
        .iter()
        .any(|s| blank(s))
    {
        return Err(invalid(
            id,
            "title, question and their English versions must not be empty",
        ));
    }
    if raw.variant.is_empty() || raw.highlight.is_empty() {
        return Err(invalid(
            id,
            "at least one variant and one highlight are required",
        ));
    }
    let mut variants = Vec::with_capacity(raw.variant.len());
    for v in &raw.variant {
        if blank(&v.label) || blank(&v.label_en) {
            return Err(invalid(
                id,
                "a variant label and label_en must not be empty",
            ));
        }
        let request = build_request(id, raw.kind, &raw.base, v)?;
        let result = run(params, raw.kind, &request)
            .map_err(|e| invalid(id, format!("variant `{}` does not run: {e}", v.label)))?;
        for pointer in &raw.highlight {
            if result.pointer(pointer).is_none() {
                return Err(invalid(
                    id,
                    format!("highlight `{pointer}` not found in variant `{}`", v.label),
                ));
            }
        }
        variants.push(Variant {
            label: v.label.clone(),
            label_en: v.label_en.clone(),
            request,
            result,
        });
    }
    Ok(Showcase {
        id: id.to_owned(),
        kind: raw.kind,
        title: raw.title,
        title_en: raw.title_en,
        question: raw.question,
        question_en: raw.question_en,
        highlight: raw.highlight,
        variants,
    })
}

impl ProtocolState {
    /// Parses and validates the state file, evaluating every showcase with
    /// `params`.
    pub fn from_toml(params: &ParamSet, text: &str) -> Result<Self> {
        let raw: RawState = toml::from_str(text).map_err(|e| Error::ParamParse {
            file: "protocol_state.toml".into(),
            message: e.to_string(),
        })?;
        if !is_iso_date(&raw.meta.retrieved) {
            return Err(invalid("meta", "`retrieved` must be a YYYY-MM-DD date"));
        }
        let mut ids = BTreeSet::new();
        for m in &raw.measure {
            check_measure(m)?;
            if !ids.insert(m.id.as_str()) {
                return Err(invalid(&m.id, "duplicate measure id"));
            }
        }
        for e in &raw.event {
            check_event(e, &ids, &raw.meta.retrieved)?;
        }
        check_synthesis(&raw.synthesis, &ids)?;
        // The summary's "next steps" are the soonest deadlines: one must exist.
        if !raw.event.iter().any(|e| e.kind == EventKind::Target) {
            return Err(invalid(
                "synthesis",
                "the summary needs at least one announced deadline",
            ));
        }
        let mut step_ids = BTreeSet::new();
        for s in &raw.step {
            check_step(s)?;
            if !step_ids.insert(s.id.as_str()) {
                return Err(invalid(&s.id, "duplicate step id"));
            }
        }
        let referenced: BTreeSet<&str> = raw
            .measure
            .iter()
            .flat_map(|m| m.showcases.iter().map(String::as_str))
            .collect();
        for name in &referenced {
            if !raw.showcase.contains_key(*name) {
                return Err(invalid(name, "showcase cited by a measure but not defined"));
            }
        }
        if let Some(orphan) = raw
            .showcase
            .keys()
            .find(|k| !referenced.contains(k.as_str()))
        {
            return Err(invalid(orphan, "showcase defined but cited by no measure"));
        }
        let mut showcases = BTreeMap::new();
        for (id, s) in raw.showcase {
            let showcase = load_showcase(params, &id, s)?;
            showcases.insert(id, showcase);
        }
        let mut events = raw.event;
        // `YYYY-MM` sorts before the days of its month.
        events.sort_by(|a, b| a.date.cmp(&b.date));
        Ok(ProtocolState {
            meta: raw.meta,
            synthesis: raw.synthesis,
            measures: raw.measure,
            events,
            steps: raw.step,
            showcases,
        })
    }

    /// The repository's `params/protocol_state.toml`, embedded at compile time.
    pub fn embedded(params: &ParamSet) -> Result<Self> {
        Self::from_toml(params, include_str!("../../../params/protocol_state.toml"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STATE: &str = include_str!("../../../params/protocol_state.toml");

    fn params() -> ParamSet {
        ParamSet::embedded().unwrap()
    }

    fn load(text: &str) -> Result<ProtocolState> {
        ProtocolState::from_toml(&params(), text)
    }

    fn reason(text: &str) -> String {
        match load(text) {
            Err(Error::StateInvalid { reason, .. }) => reason,
            other => panic!("expected StateInvalid, got {other:?}"),
        }
    }

    #[test]
    fn repository_state_loads() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(s.measures.len() >= 15);
        assert_eq!(s.showcases.len(), 4);
    }

    #[test]
    fn every_level_is_covered_for_solana() {
        let s = ProtocolState::embedded(&params()).unwrap();
        for level in [
            Level::Production,
            Level::Implemented,
            Level::Proposed,
            Level::Research,
        ] {
            assert!(
                s.measures
                    .iter()
                    .any(|m| m.chain == "solana" && m.level == level),
                "{level:?}"
            );
        }
    }

    #[test]
    fn deployed_measures_of_the_survey_are_present() {
        // docs/etat-des-lieux.md §2.2 and §2.3: production and implemented.
        let s = ProtocolState::embedded(&params()).unwrap();
        for id in [
            "solana-v1-tx-4096",
            "solana-winternitz-vault",
            "solana-falcon-clients",
            "solana-account-migration-prototype",
        ] {
            assert!(s.measures.iter().any(|m| m.id == id), "{id}");
        }
    }

    #[test]
    fn showcases_give_the_model_numbers() {
        let s = ProtocolState::embedded(&params()).unwrap();
        let tx = &s.showcases["tx-limits"];
        let falcon = &tx.variants[1].result;
        // Same value as reference scenario 02.
        assert_eq!(falcon["tx"]["total_bytes"], 1714);
        assert_eq!(falcon["tx"]["legacy"]["fits"], false);
        assert_eq!(falcon["tx"]["v1"]["fits"], true);
        assert_eq!(tx.variants[1].request["api_version"], API_VERSION);

        let mig = &s.showcases["account-migration"];
        assert_eq!(mig.variants[0].result["v1"]["txs_per_account"], 104);
        assert_eq!(mig.variants[0].request["migration"]["accounts"], 1_000_000);
        // A Falcon-signed chunk fills the legacy packet on its own.
        assert_eq!(mig.variants[1].result["legacy"]["feasible"], false);
    }

    #[test]
    fn showcase_requests_replay_through_the_json_api() {
        let s = ProtocolState::embedded(&params()).unwrap();
        for sc in s.showcases.values() {
            for v in &sc.variants {
                let out = match sc.kind {
                    ShowcaseKind::Evaluate => crate::api::evaluate_json(&v.request.to_string()),
                    ShowcaseKind::Migration => crate::api::migration_json(&v.request.to_string()),
                };
                let out: Value = serde_json::from_str(&out).unwrap();
                assert_eq!(out["result"], v.result, "{} / {}", sc.id, v.label);
            }
        }
    }

    #[test]
    fn read_claim_needs_a_url() {
        let broken = STATE.replacen(
            "sources = [{ label = \"Solana Foundation, « quantum readiness » (2026-04-27)\", label_en = \"Solana Foundation, “quantum readiness” (2026-04-27)\", url = \"https://solana.com/news/quantum-readiness\" }]",
            "sources = [{ label = \"Solana Foundation\" }]",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("URL"));
    }

    #[test]
    fn http_and_missing_sources_are_refused() {
        let broken = STATE.replacen(
            "https://solana.com/upgrades",
            "http://solana.com/upgrades",
            1,
        );
        assert!(reason(&broken).contains("https"));
        let broken = STATE.replacen(
            "sources = [{ label = \"SIMD-0461 (PR fermée)\", label_en = \"SIMD-0461 (closed PR)\", url = \"https://github.com/solana-foundation/solana-improvement-documents/pull/461\" }]",
            "sources = []",
            1,
        );
        assert!(reason(&broken).contains("source"));
    }

    #[test]
    fn duplicate_ids_and_bad_dates_are_refused() {
        let broken = STATE.replacen("id = \"near-pq-keys\"", "id = \"algorand-falcon\"", 1);
        assert!(reason(&broken).contains("duplicate"));
        let broken = STATE.replacen("since = \"2026-07-20\"", "since = \"juillet 2026\"", 1);
        assert!(reason(&broken).contains("since"));
    }

    #[test]
    fn unknown_or_orphan_showcases_are_refused() {
        let broken = STATE.replacen("showcases = [\"tx-limits\"]", "showcases = [\"nope\"]", 1);
        assert!(reason(&broken).contains("not defined"));
        let broken = STATE.replace("showcases = [\"account-migration\"]", "");
        let broken = broken.replace(
            "showcases = [\"account-migration\", \"key-transport\"]",
            "showcases = [\"key-transport\"]",
        );
        assert!(reason(&broken).contains("cited by no measure"));
    }

    #[test]
    fn broken_showcases_are_refused() {
        let broken = STATE.replacen("\"/tx/total_bytes\"", "\"/tx/typo\"", 1);
        assert!(reason(&broken).contains("highlight"));
        let broken = STATE.replacen(
            "replace = { qc = { family = \"bls\", encoding = \"uncompressed\" } }",
            "replace = { qcc = { family = \"bls\", encoding = \"uncompressed\" } }",
            1,
        );
        assert!(reason(&broken).contains("absent from `base`"));
        let broken = STATE.replacen(
            "scheme = \"ml-dsa-44\", pk = \"carried\" }] } }",
            "scheme = \"rsa\" }] } }",
            1,
        );
        assert!(reason(&broken).contains("does not run"));
    }

    #[test]
    fn gaps_are_research_only() {
        let research = STATE.replacen(
            "level = \"research\"\ntitle = \"Agrégation post-quantique",
            "level = \"research\"\ngap = true\ntitle = \"Agrégation post-quantique",
            1,
        );
        assert_ne!(research, STATE);
        assert!(load(&research).unwrap().measures.iter().any(|m| m.gap));
        let broken = STATE.replacen(
            "level = \"proposed\"\ntitle = \"Quantumglow",
            "level = \"proposed\"\ngap = true\ntitle = \"Quantumglow",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("gap"));
    }

    #[test]
    fn events_are_sorted_and_checked() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(s.events.len() >= 10);
        assert!(s.events.windows(2).all(|w| w[0].date <= w[1].date));
        assert!(s.events.iter().any(|e| e.kind == EventKind::Target));
        let broken = STATE.replacen(
            "measures = [\"solana-pq-roadmap\"]",
            "measures = [\"nope\"]",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("unknown measure"));
        let broken = STATE.replacen("date = \"2027-03-31\"", "date = \"mars 2027\"", 1);
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("date"));
        // A deadline already past, or a step in the future, is refused.
        let broken = STATE.replacen("date = \"2027-03-31\"", "date = \"2026-12-01\"", 1);
        assert!(reason(&broken).contains("`target`"));
        let broken = STATE.replacen(
            "date = \"2026-12-06\"\nkind = \"done\"",
            "date = \"2027-01-06\"\nkind = \"done\"",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("`done`"));
        // Edges: a deadline on the survey day or in its month is refused, a
        // step on the survey day is accepted.
        for date in ["2026-12-07", "2026-12"] {
            let broken = STATE.replacen("date = \"2027-03-31\"", &format!("date = \"{date}\""), 1);
            assert!(reason(&broken).contains("`target`"), "{date}");
        }
        let same_day = STATE.replacen(
            "date = \"2026-12-06\"\nkind = \"done\"",
            "date = \"2026-12-07\"\nkind = \"done\"",
            1,
        );
        assert_ne!(same_day, STATE);
        assert!(load(&same_day).is_ok());
    }

    #[test]
    fn synthesis_cites_known_measures() {
        let s = ProtocolState::embedded(&params()).unwrap();
        // Across networks: the sentences cite measures of several chains.
        let chains: BTreeSet<&str> = s
            .synthesis
            .sentences
            .iter()
            .flat_map(|x| &x.measures)
            .filter_map(|id| s.measures.iter().find(|m| &m.id == id))
            .map(|m| m.chain.as_str())
            .collect();
        assert!(chains.len() >= 3, "{chains:?}");
        assert!(s.synthesis.sentences.len() >= 3);
        let broken = STATE.replacen(
            "measures = [\"algorand-falcon\", \"near-pq-keys\", \"liquid-shrincs\"]\n",
            "measures = [\"nope\"]\n",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("unknown measure"));
        let broken = STATE.replacen(
            "measures = [\"algorand-falcon\", \"near-pq-keys\", \"liquid-shrincs\"]\n",
            "measures = []\n",
            1,
        );
        assert!(reason(&broken).contains("at least one measure"));
        let broken = STATE.replace("kind = \"target\"", "kind = \"done\"");
        assert!(reason(&broken).contains("`done`") || reason(&broken).contains("deadline"));
    }

    #[test]
    fn deadlines_name_an_actor_and_a_criterion() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(
            s.events
                .iter()
                .filter(|e| e.kind == EventKind::Target)
                .all(|e| e.actor.is_some() && e.done_when.is_some() && e.done_when_en.is_some())
        );
        let broken = STATE.replacen("actor = \"Anza\"\n", "", 1);
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("actor"));
        let broken = STATE.replacen("done_when_en = ", "# done_when_en = ", 1);
        assert!(reason(&broken).contains("done_when"));
        // Year precision is kept as given.
        let year = STATE.replacen("date = \"2029-12\"", "date = \"2029\"", 1);
        assert_ne!(year, STATE);
        assert!(load(&year).unwrap().events.iter().any(|e| e.date == "2029"));
    }

    #[test]
    fn steps_are_documented_and_dated() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(s.steps.iter().any(|x| x.status == StepStatus::Available));
        assert!(
            s.steps
                .iter()
                .all(|x| x.refs.iter().all(|r| r.url.is_some()))
        );
        let broken = STATE.replacen("id = \"second-machine\"", "id = \"finality-latency\"", 1);
        assert!(reason(&broken).contains("duplicate step"));
        let broken = STATE.replacen(
            "id = \"finality-latency\"",
            "id = \"finality-latency\"\nreviewed = \"bientôt\"",
            1,
        );
        assert!(reason(&broken).contains("reviewed"));
        let broken = STATE.replacen(
            "url = \"https://github.com/noegng/quantum-atlas/blob/main/PRD.md\" }",
            "}",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("URL"));
    }

    #[test]
    fn every_text_has_an_english_version() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(
            s.measures
                .iter()
                .all(|m| !blank(&m.title_en) && !blank(&m.summary_en))
        );
        assert!(s.events.iter().all(|e| !blank(&e.title_en)));
        // An empty translation is refused like an empty text.
        let broken = STATE.replacen("summary_en = \"", "summary_en = \" \" # \"", 1);
        assert_ne!(broken, STATE);
        assert!(load(&broken).is_err());
        for field in ["title_en", "question_en", "label_en"] {
            let from = format!("\n{field} = \"");
            let broken = STATE.replacen(&from, &format!("\n{field} = \"\" # \""), 1);
            assert_ne!(broken, STATE, "{field} absent from the state");
            assert!(reason(&broken).contains("empty"), "{field}");
        }
        // A source's optional English label, when given, must not be empty.
        let broken = STATE.replacen(
            "label_en = \"SIMD-0461 (closed PR)\"",
            "label_en = \" \"",
            1,
        );
        assert_ne!(broken, STATE);
        assert!(reason(&broken).contains("must not be empty"));
    }

    #[test]
    fn a_lead_needs_both_languages() {
        let s = ProtocolState::embedded(&params()).unwrap();
        assert!(s.measures.iter().any(|m| m.lead.is_some()));
        let broken = STATE.replacen("\nlead_en = \"", "\nignored_lead_en = \"", 1);
        assert_ne!(broken, STATE);
        assert!(load(&broken).is_err());
        let broken = STATE.replacen("\nlead_en = \"", "\nlead_en = \" \" # \"", 1);
        assert!(reason(&broken).contains("lead and lead_en"));
    }

    #[test]
    fn unknown_fields_and_levels_are_refused() {
        let broken = STATE.replacen("level = \"research\"", "level = \"rumour\"", 1);
        assert!(matches!(load(&broken), Err(Error::ParamParse { .. })));
        let broken = STATE.replacen("chain = \"sui\"", "chain = \"sui\"\ntypo = 1", 1);
        assert!(matches!(load(&broken), Err(Error::ParamParse { .. })));
    }
}
