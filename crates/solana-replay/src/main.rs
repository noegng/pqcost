//! `solana-replay` (PRD §9.5, FR-40, FR-41, FR-43): reads a sample of
//! Solana mainnet blocks through a public RPC and writes the histogram of
//! their transactions to `data/replay/<date>.json`.
//!
//! Read-only (CLAUDE.md §9): `getEpochInfo`, `getEpochSchedule` and
//! `getBlock` only, no key, no transaction sent, one request every
//! `--delay-ms` milliseconds.
//!
//! Usage: `cargo run --release -p solana-replay -- [--rpc URL] [--epoch N]
//! [--blocks 300] [--delay-ms 3000] [--out PATH]`

mod decode;

use std::collections::BTreeMap;
use std::process::Command;
use std::thread::sleep;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, bail};
use base64::Engine;
use pqcost_core::replay::{
    Category, ReplaySample, SAMPLE_FORMAT, SampleEntry, SampleMeta, TxVersion,
};
use serde_json::{Value, json};

const PUBLIC_RPC: &str = "https://api.mainnet-beta.solana.com";
/// Consecutive slots tried when the sampled one has no block.
const SKIP_TRIES: u64 = 4;
/// Retries of one request after a rate limit or a transient error.
const RETRIES: u32 = 6;

struct Args {
    rpc: String,
    epoch: Option<u64>,
    blocks: u64,
    delay: Duration,
    out: Option<String>,
}

fn parse_args() -> Result<Args> {
    let mut a = Args {
        rpc: PUBLIC_RPC.to_owned(),
        epoch: None,
        blocks: 300,
        delay: Duration::from_millis(3000),
        out: None,
    };
    let mut it = std::env::args().skip(1);
    while let Some(flag) = it.next() {
        let mut value = || it.next().with_context(|| format!("{flag} needs a value"));
        match flag.as_str() {
            "--rpc" => a.rpc = value()?,
            "--epoch" => a.epoch = Some(value()?.parse()?),
            "--blocks" => a.blocks = value()?.parse()?,
            "--delay-ms" => a.delay = Duration::from_millis(value()?.parse()?),
            "--out" => a.out = Some(value()?),
            other => bail!("unknown argument {other}"),
        }
    }
    if a.blocks == 0 {
        bail!("--blocks must be positive");
    }
    Ok(a)
}

struct Rpc {
    url: String,
    delay: Duration,
    agent: ureq::Agent,
}

/// Outcome of `getBlock` for one slot.
enum Block {
    Found(Value),
    /// No block at this slot (skipped by its leader, or not stored).
    Missing,
}

impl Rpc {
    fn new(url: String, delay: Duration) -> Self {
        let agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(120)))
            .http_status_as_error(false)
            .build()
            .new_agent();
        Self { url, delay, agent }
    }

    /// One JSON-RPC call, paced and retried on rate limits (HTTP 429) and
    /// server errors, with a doubling pause.
    fn call(&self, method: &str, params: Value) -> Result<Value> {
        let body =
            json!({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).to_string();
        let mut pause = self.delay;
        for attempt in 0..=RETRIES {
            sleep(self.delay);
            let resp = self
                .agent
                .post(&self.url)
                .header("content-type", "application/json")
                .send(&body);
            match resp {
                Ok(mut r) if r.status() == 200 => {
                    let text = r
                        .body_mut()
                        .with_config()
                        .limit(64 << 20)
                        .read_to_string()?;
                    return serde_json::from_str(&text).context("RPC answer is not JSON");
                }
                Ok(r) if r.status() == 429 || r.status().is_server_error() => {
                    eprintln!(
                        "  {method}: HTTP {}, pause {:?} (try {attempt})",
                        r.status(),
                        pause
                    );
                }
                Ok(r) => bail!("{method}: HTTP {}", r.status()),
                Err(e) => eprintln!("  {method}: {e}, pause {pause:?} (try {attempt})"),
            }
            sleep(pause);
            pause *= 2;
        }
        bail!("{method}: still failing after {RETRIES} retries")
    }

    fn result(&self, method: &str, params: Value) -> Result<Value> {
        let v = self.call(method, params)?;
        if let Some(e) = v.get("error") {
            bail!("{method}: {e}");
        }
        v.get("result")
            .cloned()
            .with_context(|| format!("{method}: no result"))
    }

    fn block(&self, slot: u64) -> Result<Block> {
        let v = self.call(
            "getBlock",
            json!([slot, {
                "encoding": "base64",
                "transactionDetails": "full",
                "rewards": false,
                "maxSupportedTransactionVersion": 1,
                "commitment": "finalized",
            }]),
        )?;
        if let Some(e) = v.get("error") {
            // -32007: slot skipped; -32009: missing in long-term storage.
            return match e.get("code").and_then(Value::as_i64) {
                Some(-32007 | -32009 | -32004) => Ok(Block::Missing),
                _ => bail!("getBlock {slot}: {e}"),
            };
        }
        match v.get("result") {
            Some(Value::Null) | None => Ok(Block::Missing),
            Some(b) => Ok(Block::Found(b.clone())),
        }
    }
}

type Key = (TxVersion, Category, u64, u64);

fn command_line(program: &str, args: &[&str]) -> String {
    Command::new(program)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
        .unwrap_or_else(|| "unknown".to_owned())
}

/// `YYYY-MM-DD` (UTC) from the system clock (civil-from-days algorithm).
fn today() -> Result<String> {
    let days = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() / 86_400)?;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    Ok(format!("{y:04}-{m:02}-{d:02}"))
}

fn main() -> Result<()> {
    let args = parse_args()?;
    let rpc = Rpc::new(args.rpc.clone(), args.delay);

    let schedule = rpc.result("getEpochSchedule", json!([]))?;
    let info = rpc.result("getEpochInfo", json!([{"commitment": "finalized"}]))?;
    let slots_per_epoch = schedule["slotsPerEpoch"]
        .as_u64()
        .context("slotsPerEpoch")?;
    if schedule["warmup"].as_bool() != Some(false)
        || schedule["firstNormalSlot"].as_u64() != Some(0)
    {
        bail!("epoch schedule with warmup: slot arithmetic not supported");
    }
    let current = info["epoch"].as_u64().context("epoch")?;
    // Default: the last complete epoch.
    let epoch = args.epoch.unwrap_or(current.saturating_sub(1));
    if epoch >= current {
        bail!("epoch {epoch} is not complete (current: {current})");
    }
    let first_slot = epoch * slots_per_epoch;
    let last_slot = first_slot + slots_per_epoch - 1;
    let step = slots_per_epoch / args.blocks;
    eprintln!(
        "epoch {epoch}, slots {first_slot}..={last_slot}, {} blocks every {step} slots, {:?} between requests",
        args.blocks, args.delay
    );

    let mut hist: BTreeMap<Key, u64> = BTreeMap::new();
    let (mut read, mut skipped, mut undecoded) = (0u64, 0u64, 0u64);
    for i in 0..args.blocks {
        // Middle of each interval: evenly spread, deterministic.
        let base = first_slot + i * step + step / 2;
        let mut found = None;
        for slot in base..(base + SKIP_TRIES).min(last_slot + 1) {
            match rpc.block(slot)? {
                Block::Found(b) => {
                    found = Some(b);
                    break;
                }
                Block::Missing => skipped += 1,
            }
        }
        let Some(block) = found else {
            eprintln!("  no block near slot {base}");
            continue;
        };
        read += 1;
        let txs = block["transactions"].as_array().context("transactions")?;
        for tx in txs {
            let raw = tx["transaction"][0]
                .as_str()
                .context("base64 transaction")?;
            let bytes = base64::engine::general_purpose::STANDARD.decode(raw)?;
            match decode::decode(&bytes, &tx["version"]) {
                Ok(d) => {
                    *hist
                        .entry((d.version, d.category, d.signatures, d.message_bytes))
                        .or_default() += 1;
                }
                Err(e) => {
                    undecoded += 1;
                    eprintln!("  slot near {base}: undecoded transaction ({e})");
                }
            }
        }
        if (i + 1) % 10 == 0 {
            let total: u64 = hist.values().sum();
            eprintln!("  {}/{} blocks, {total} transactions", i + 1, args.blocks);
        }
    }
    if undecoded > 0 {
        bail!("{undecoded} transaction(s) could not be decoded: no file written");
    }

    let collected = today()?;
    let sample = ReplaySample {
        format: SAMPLE_FORMAT,
        meta: SampleMeta {
            rpc: args.rpc,
            epoch,
            first_slot,
            last_slot,
            sampling: format!(
                "{} slots evenly spread over the epoch (one every {step}, middle of each interval); when a slot has no block, the next ones are tried, up to {SKIP_TRIES}",
                args.blocks
            ),
            blocks_requested: args.blocks,
            blocks_read: read,
            blocks_skipped: skipped,
            collected: collected.clone(),
            collector_commit: {
                let head = command_line("git", &["rev-parse", "HEAD"]);
                // A modified working tree is flagged: the commit alone would not
                // describe the collector that ran.
                if command_line("git", &["status", "--porcelain", "--", "crates"]).is_empty() {
                    head
                } else {
                    format!("{head}-dirty")
                }
            },
            rustc: command_line("rustc", &["--version"]),
        },
        entries: hist
            .into_iter()
            .map(
                |((version, category, signatures, message_bytes), count)| SampleEntry {
                    version,
                    category,
                    signatures,
                    message_bytes,
                    count,
                },
            )
            .collect(),
    };
    let out = args
        .out
        .unwrap_or_else(|| format!("data/replay/{collected}-epoch-{epoch}.json"));
    if let Some(dir) = std::path::Path::new(&out).parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(&out, serde_json::to_string_pretty(&sample)? + "\n")?;
    let total: u64 = sample.entries.iter().map(|e| e.count).sum();
    eprintln!(
        "{out}: {read} blocks, {skipped} empty slots, {total} transactions, {} histogram entries",
        sample.entries.len()
    );
    Ok(())
}
