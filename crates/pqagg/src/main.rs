//! `pqagg`: measures each aggregation construction at each n (FR-51) and
//! writes one JSON per run to `data/measured/aggregation/` (PRD §6.2,
//! extended).
//!
//! Usage, from `crates/pqagg` (its `.cargo/config.toml` sets the CPU flags):
//!   cargo run --release -- export [--out ../../data/measured/aggregation] [--only ID]
//!
//! `export` runs every measurement in a child process of its own
//! (`pqagg measure ID N ...`), so each peak memory is that run's alone and a
//! run killed for lack of memory does not stop the others.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use anyhow::{Context, Result, bail};
use pqagg::falcon_labrador::FalconLabrador;
use pqagg::leanvm::LeanVm;
use pqagg::lemur::Lemur;
use pqagg::{Aggregator, Library};
use serde_json::{Value, json};

/// leanVM's allocator for every family: the one its own benchmark uses.
/// `unsafe_code` stays forbidden here: the allocator's `unsafe` lives in
/// the pinned dependency.
#[global_allocator]
static ALLOCATOR: allocator::Jemalloc = allocator::Jemalloc;

/// One measurement: construction, n, settings.
struct Plan {
    id: &'static str,
    n: usize,
    log_inv_rate: usize,
    low_memory: bool,
}

/// FR-51, as decided for palier 5 (docs/plan-palier-5.md §2).
fn plans() -> Vec<Plan> {
    let mut plans = Vec::new();
    for log_inv_rate in [1, 2] {
        for n in [100, 1000, 10_000] {
            plans.push(Plan {
                id: "leanvm-xmss",
                n,
                log_inv_rate,
                // About 20 GB without it at n = 10 000, on a 24 GB machine.
                low_memory: n > 1000,
            });
        }
    }
    for n in [100, 1024, 8192, 10_000] {
        plans.push(Plan {
            id: "lemur",
            n,
            log_inv_rate: 0,
            low_memory: false,
        });
    }
    for n in [8, 32, 64, 100] {
        plans.push(Plan {
            id: "falcon-labrador",
            n,
            log_inv_rate: 0,
            low_memory: false,
        });
    }
    plans
}

/// Measured passes after one warm-up pass.
fn repeats(n: usize) -> usize {
    if n <= 1024 { 5 } else { 3 }
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("measure") => {
            let id = args.get(1).context("measure ID N RATE LOW_MEMORY")?;
            let n: usize = args.get(2).context("N")?.parse()?;
            let rate: usize = args.get(3).context("RATE")?.parse()?;
            let low_memory = args.get(4).is_some_and(|a| a == "low-memory");
            let record = match id.as_str() {
                "leanvm-xmss" => measure(&LeanVm::new(rate, low_memory), n)?,
                "lemur" => measure(&Lemur::new(20, 2, Some(cache_dir())), n)?,
                "falcon-labrador" => measure(&FalconLabrador, n)?,
                _ => bail!("unknown construction {id}"),
            };
            println!("{record}");
            Ok(())
        }
        Some("export") => {
            let mut out = PathBuf::from("../../data/measured/aggregation");
            let mut only = None;
            let mut rest = args[1..].iter();
            while let Some(a) = rest.next() {
                match a.as_str() {
                    "--out" => out = rest.next().context("--out DIR")?.into(),
                    "--only" => only = Some(rest.next().context("--only ID")?.clone()),
                    _ => bail!("unknown argument {a}"),
                }
            }
            export(&out, only.as_deref())
        }
        _ => bail!(
            "usage: pqagg export [--out DIR] [--only ID] | pqagg measure ID N RATE [low-memory]"
        ),
    }
}

/// Generated Lemur signers, kept between runs (2 keys take 13 minutes).
fn cache_dir() -> PathBuf {
    PathBuf::from("target/pqagg-cache")
}

/// One measurement in this process: what `export` reads from the child.
fn measure<A: Aggregator>(a: &A, n: usize) -> Result<Value> {
    let start = Instant::now();
    let s = a.signers(n)?;
    let prepare_ns = start.elapsed().as_nanos();

    let k = repeats(n);
    let mut aggregate_ns = Vec::with_capacity(k);
    let mut agg = a.aggregate(&s.signers)?; // warm-up, discarded
    for _ in 0..k {
        let start = Instant::now();
        agg = a.aggregate(&s.signers)?;
        aggregate_ns.push(start.elapsed().as_nanos());
    }
    let mut verify_ns = Vec::with_capacity(k);
    for _ in 0..k {
        let start = Instant::now();
        let ok = a.verify(&s.signers, &agg);
        verify_ns.push(start.elapsed().as_nanos());
        if !ok {
            bail!("{} aggregate of {n} does not verify", a.id());
        }
    }
    let mut bad = agg.clone();
    let middle = bad.len() / 2;
    if let Some(b) = bad.get_mut(middle) {
        *b ^= 1;
    }
    if a.verify(&s.signers, &bad) {
        bail!("{} accepts an altered aggregate", a.id());
    }
    let library: Library = a.library();
    Ok(json!({
        "construction": a.id(),
        "family": a.family(),
        "scheme": a.scheme(),
        "library": {"name": library.name, "repo": library.repo, "commit": library.commit},
        "n": n,
        "distinct_signers": s.distinct,
        "settings": a.settings(),
        "sizes": {"aggregate_bytes": agg.len()},
        "timings_ns": {
            "prepare": prepare_ns,
            "aggregate": summary(&aggregate_ns),
            "verify": summary(&verify_ns),
        },
        "altered_aggregate_rejected": true,
        "peak_memory_bytes": bench_harness::peak_rss_bytes(),
        "peak_memory_scope": "peak resident set of the whole process, signer generation included",
        "notes": a.notes(n),
    }))
}

/// Median, extremes and every pass, in nanoseconds.
fn summary(ns: &[u128]) -> Value {
    let mut sorted = ns.to_vec();
    sorted.sort_unstable();
    let median = match sorted.len() {
        0 => 0,
        l if l % 2 == 1 => sorted[l / 2],
        l => (sorted[l / 2 - 1] + sorted[l / 2]).div_ceil(2),
    };
    json!({
        "median": median,
        "min": sorted.first(),
        "max": sorted.last(),
        "samples": sorted.len(),
        "runs": ns,
    })
}

fn export(out: &Path, only: Option<&str>) -> Result<()> {
    if !Path::new(".cargo/config.toml").exists() {
        bail!("run from crates/pqagg, so that its .cargo/config.toml applies");
    }
    let date = cmd("date", &["-u", "+%Y-%m-%d"])?;
    let env = environment(&date)?;
    std::fs::create_dir_all(out)?;
    let exe = std::env::current_exe()?;
    let mut failures = Vec::new();
    for p in plans().iter().filter(|p| only.is_none_or(|o| o == p.id)) {
        let label = format!("{} n={} rate={}", p.id, p.n, p.log_inv_rate);
        eprintln!("measuring {label}");
        // A run that aborts is tried again, up to ATTEMPTS times; every
        // failure is recorded in the JSON, never dropped.
        let mut failed = Vec::new();
        let mut record = None;
        for _ in 0..ATTEMPTS {
            let mut child = Command::new(&exe);
            child
                .args([
                    "measure",
                    p.id,
                    &p.n.to_string(),
                    &p.log_inv_rate.to_string(),
                ])
                .env("RUST_BACKTRACE", "1");
            if p.low_memory {
                child.arg("low-memory");
            }
            let output = child.output()?;
            if output.status.success() {
                // The record is the last line: a library may print progress before it.
                let stdout = String::from_utf8(output.stdout)?;
                let last = stdout.lines().rev().find(|l| !l.trim().is_empty());
                record = Some(serde_json::from_str::<Value>(last.context("no record")?)?);
                break;
            }
            let why = failure(&output.status, &String::from_utf8_lossy(&output.stderr));
            eprintln!("  attempt failed: {why}");
            failed.push(why);
        }
        let Some(mut record) = record else {
            failures.push(format!("{label}: {}", failed.join(" | ")));
            continue;
        };
        record["attempts"] = json!(failed.len() + 1);
        record["failed_attempts"] = json!(failed);
        if let (Some(notes), false) = (record["notes"].as_array_mut(), failed.is_empty()) {
            notes.push(json!(format!(
                "{} of {} attempts aborted before this one succeeded: {}",
                failed.len(),
                failed.len() + 1,
                failed.join(" | ")
            )));
        }
        record["env"] = env.clone();
        record["provenance"] = json!("measured");
        let rate = if p.log_inv_rate > 0 {
            format!("-rate{}", p.log_inv_rate)
        } else {
            String::new()
        };
        let path = out.join(format!("{date}-{}{rate}-{}.json", p.id, p.n));
        std::fs::write(&path, serde_json::to_string_pretty(&record)? + "\n")?;
        eprintln!("  wrote {}", path.display());
    }
    if !failures.is_empty() {
        bail!("failed measurements:\n{}", failures.join("\n"));
    }
    Ok(())
}

/// Attempts per measurement before it is reported as failed.
const ATTEMPTS: usize = 3;

/// Why a child failed: its status, the panic message and the first frames
/// of the measured libraries (the backtrace is on).
fn failure(status: &std::process::ExitStatus, stderr: &str) -> String {
    let lines: Vec<&str> = stderr.lines().map(str::trim).collect();
    let mut parts = vec![status.to_string()];
    if let Some(i) = lines.iter().position(|l| l.contains("panicked at")) {
        parts.extend(lines.get(i + 1).map(|m| (*m).to_string()));
    }
    let frames = [
        "aggregate_falcon::",
        "labrador::",
        "falcon_relation::",
        "lemur_rs::",
        "aggregation::",
    ];
    parts.extend(
        lines
            .iter()
            .filter(|l| frames.iter().any(|f| l.contains(f)))
            .take(3)
            .map(|l| {
                l.trim_start_matches(|c: char| c.is_ascii_digit() || c == ':' || c == ' ')
                    .to_string()
            }),
    );
    parts.join("; ")
}

/// As `pqbench`'s environment, plus the build flags of this crate.
fn environment(date: &str) -> Result<Value> {
    let cpu = cmd("sysctl", &["-n", "machdep.cpu.brand_string"]).or_else(|_| {
        std::fs::read_to_string("/proc/cpuinfo")
            .ok()
            .and_then(|c| {
                c.lines().find_map(|l| {
                    l.strip_prefix("model name")
                        .map(|v| v.trim_start_matches([' ', '\t', ':']).to_string())
                })
            })
            .context("cpu model")
    })?;
    let commit = cmd("git", &["rev-parse", "HEAD"])?;
    let dirty = !cmd("git", &["status", "--porcelain"])?.is_empty();
    Ok(json!({
        "cpu": cpu,
        "cores": std::thread::available_parallelism().map_or(0, usize::from),
        "memory_bytes": cmd("sysctl", &["-n", "hw.memsize"]).ok().and_then(|m| m.parse::<u64>().ok()),
        "os": format!("{} {}", cmd("uname", &["-s"])?, cmd("uname", &["-r"])?),
        "arch": std::env::consts::ARCH,
        "rustc": cmd("rustc", &["--version"])?,
        "bench_profile": "release (lto thin, codegen-units 1, target-cpu=native)",
        "export_profile": if cfg!(debug_assertions) { "debug" } else { "release" },
        "bench_commit": if dirty { format!("{commit}-dirty") } else { commit },
        "dep_commit": "see library.commit",
        "date": date,
    }))
}

fn cmd(program: &str, args: &[&str]) -> Result<String> {
    let out = Command::new(program).args(args).output()?;
    if !out.status.success() {
        bail!("{program} failed");
    }
    Ok(String::from_utf8(out.stdout)?.trim().to_string())
}
