//! `pqbench`: writes one JSON per scheme (PRD §6.2) from the Criterion
//! results of `cargo bench -p pqbench`, plus sizes, peak heap and the
//! environment of the run.
//!
//! Usage, from the repository root:
//!   cargo bench -p pqbench
//!   cargo run -p pqbench --release -- --out data/measured

use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, bail};
use peak_alloc::PeakAlloc;
use pqbench::{SEED, Scheme, for_each_scheme, message};
use serde_json::{Value, json};

/// Counts heap bytes in use and their peak. `unsafe_code` stays forbidden
/// in the workspace: the allocator's `unsafe` lives in `peak_alloc`.
#[global_allocator]
static HEAP: PeakAlloc = PeakAlloc;

/// Peak heap bytes allocated by `f` above what was in use before it.
fn peak_heap<T>(f: impl FnOnce() -> T) -> (T, usize) {
    let base = HEAP.current_usage();
    HEAP.reset_peak_usage();
    let out = f();
    (out, HEAP.peak_usage().saturating_sub(base))
}

/// Length of the signed message, as in the benches.
const MSG_BYTES: usize = 150;

struct Run {
    criterion: PathBuf,
    out: PathBuf,
    date: String,
    env: Value,
    lock: String,
}

fn main() -> Result<()> {
    let mut args = std::env::args().skip(1);
    let mut criterion = PathBuf::from("target/criterion");
    let mut out = PathBuf::from("data/measured");
    while let Some(a) = args.next() {
        match a.as_str() {
            "--criterion" => criterion = args.next().context("--criterion <dir>")?.into(),
            "--out" => out = args.next().context("--out <dir>")?.into(),
            _ => bail!("unknown argument {a}; usage: pqbench [--criterion DIR] [--out DIR]"),
        }
    }
    let date = cmd("date", &["-u", "+%Y-%m-%d"])?;
    let run = Run {
        env: environment(&date)?,
        lock: std::fs::read_to_string("Cargo.lock").context("run from the repository root")?,
        criterion,
        out,
        date,
    };
    std::fs::create_dir_all(&run.out)?;
    let mut failures = Vec::new();
    for_each_scheme!(export_or_record, &run, &mut failures);
    if !failures.is_empty() {
        bail!("{}", failures.join("\n"));
    }
    Ok(())
}

/// Exports one scheme; an error is kept so the other schemes still run.
fn export_or_record<S: Scheme>(run: &Run, failures: &mut Vec<String>, s: &S) {
    if let Err(e) = export(run, s) {
        failures.push(format!("{}: {e:#}", s.id()));
    }
}

fn export<S: Scheme>(run: &Run, s: &S) -> Result<()> {
    let msg = message(MSG_BYTES);
    let ((mut sk, pk), keygen_heap) = peak_heap(|| s.keygen(&SEED));
    let (sig, sign_heap) = peak_heap(|| s.sign(&mut sk, &msg));
    let (ok, verify_heap) = peak_heap(|| s.verify(&pk, &msg, &sig));
    if !ok {
        bail!("{}: the signature does not verify", s.id());
    }
    let mut timings = serde_json::Map::new();
    for op in ["keygen", "sign", "verify"] {
        timings.insert(op.into(), estimate(&run.criterion, s.id(), op)?);
    }
    let mut doc = json!({
        "scheme": s.id(),
        "parameter_set": s.parameter_set(),
        "security_level": s.security_level(),
        "sizes": { "pk": pk.len(), "sig": sig.len(), "sk": s.signing_key_bytes(&sk) },
        "timings_ns": timings,
        "peak_mem_bytes": keygen_heap.max(sign_heap).max(verify_heap),
        "peak_mem_bytes_by_op": { "keygen": keygen_heap, "sign": sign_heap, "verify": verify_heap },
        "library": locked(&run.lock, s.library())?,
        "env": run.env,
        "method": {
            "message_bytes": MSG_BYTES,
            "keys": "derived from a fixed public seed (pqbench::SEED), test keys only; keygen cycles through 64 seeds (first byte 0..63)",
            "sign": "cycles through 64 messages of message_bytes (first byte 0..63), so rejection-sampling retries are averaged",
            "verify": "decodes the public key and signature bytes, then verifies (for ML-DSA, decoding includes ExpandA and hashing the key, FIPS 204); BLS: signature subgroup check on, public key assumed validated at registration",
            "timings": "Criterion median over its samples; ci95 is Criterion's bootstrap interval of the median",
            "peak_mem": "heap only (counting global allocator), one call per operation; stack not counted",
        },
        "provenance": "measured",
    });
    if s.id() == "bls12-381" {
        let mut agg = serde_json::Map::new();
        for n in [100, 1000] {
            agg.insert(
                n.to_string(),
                json!({
                    "aggregate": estimate(&run.criterion, s.id(), &format!("aggregate-{n}"))?,
                    "verify_aggregate": estimate(&run.criterion, s.id(), &format!("verify-aggregate-{n}"))?,
                }),
            );
        }
        doc["aggregation_ns"] = Value::Object(agg);
        doc["method"]["aggregation"] = json!(
            "n signatures of the same message: aggregate them, then FastAggregateVerify against the n public keys (key aggregation included)"
        );
    }
    let path = run.out.join(format!("{}-{}.json", run.date, s.id()));
    std::fs::write(&path, serde_json::to_string_pretty(&doc)? + "\n")?;
    println!("{}", path.display());
    Ok(())
}

/// Median and 95 % interval of one Criterion bench, in nanoseconds.
fn estimate(dir: &Path, group: &str, function: &str) -> Result<Value> {
    let base = dir.join(group).join(function).join("new");
    let read = |f: &str| -> Result<Value> {
        let p = base.join(f);
        let text = std::fs::read_to_string(&p)
            .with_context(|| format!("{}: run `cargo bench -p pqbench` first", p.display()))?;
        Ok(serde_json::from_str(&text)?)
    };
    let est = read("estimates.json")?;
    let samples = read("sample.json")?["iters"].as_array().map_or(0, Vec::len);
    let m = &est["median"];
    let ci = &m["confidence_interval"];
    Ok(json!({
        "median": m["point_estimate"],
        "ci95": [ci["lower_bound"], ci["upper_bound"]],
        "samples": samples,
    }))
}

/// Exact version and checksum of a crate in `Cargo.lock`: crates.io
/// releases are immutable, so this pins the measured code as a commit would.
fn locked(lock: &str, name: &str) -> Result<Value> {
    let entry = lock
        .split("[[package]]")
        .find(|p| p.lines().any(|l| l == format!("name = \"{name}\"")))
        .with_context(|| format!("{name} not in Cargo.lock"))?;
    let field = |k: &str| {
        entry
            .lines()
            .find_map(|l| l.strip_prefix(&format!("{k} = \"")))
            .map(|v| v.trim_end_matches('"').to_string())
    };
    Ok(json!({
        "name": name,
        "version": field("version"),
        "source": field("source"),
        "checksum": field("checksum"),
    }))
}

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
    let cores = std::thread::available_parallelism().map_or(0, usize::from);
    let commit = cmd("git", &["rev-parse", "HEAD"])?;
    let dirty = !cmd("git", &["status", "--porcelain"])?.is_empty();
    Ok(json!({
        "cpu": cpu,
        "cores": cores,
        "os": format!("{} {}", cmd("uname", &["-s"])?, cmd("uname", &["-r"])?),
        "arch": std::env::consts::ARCH,
        "rustc": cmd("rustc", &["--version"])?,
        "bench_profile": "bench (cargo bench: release settings, opt-level 3)",
        "export_profile": if cfg!(debug_assertions) { "debug" } else { "release" },
        "bench_commit": if dirty { format!("{commit}-dirty") } else { commit },
        "dep_commit": "see library: crates.io version and checksum",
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
