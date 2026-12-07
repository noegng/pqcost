//! Criterion benches (CLAUDE.md §5): keygen, sign and verify of every
//! scheme, and BLS aggregation for committees of 100 and 1000.
//! Results are read back from `target/criterion` by `pqbench export`.

use std::hint::black_box;
use std::time::Duration;

use criterion::{BatchSize, Criterion, criterion_group, criterion_main};
use pqbench::bls::Committee;
use pqbench::{SEED, Scheme, for_each_scheme, message};

/// Length of the signed message: the simple transfer of `params/solana.toml`.
const MSG_BYTES: usize = 150;

fn bench_scheme<S: Scheme>(c: &mut Criterion, s: &S) {
    let msg = message(MSG_BYTES);
    let mut group = c.benchmark_group(s.id());
    // SLH-DSA-128s signs in a fraction of a second: fewer samples, same method.
    if s.id() == "slh-dsa-128s" {
        group
            .sample_size(10)
            .measurement_time(Duration::from_secs(20));
    }
    // Falcon key generation also rejects and retries: cycle through 64 seeds.
    let seeds: Vec<[u8; 32]> = (0..64u8)
        .map(|i| {
            let mut seed = SEED;
            seed[0] = i;
            seed
        })
        .collect();
    let mut k = 0;
    group.bench_function("keygen", |b| {
        b.iter(|| {
            k = (k + 1) % seeds.len();
            s.keygen(black_box(&seeds[k]))
        })
    });
    let (mut sk, pk) = s.keygen(&SEED);
    // ML-DSA and Falcon reject and retry; with deterministic signing a fixed
    // message always takes the same number of rounds. Cycling through 64
    // messages of the same length averages over that count.
    let msgs: Vec<Vec<u8>> = (0..64u8)
        .map(|i| {
            let mut m = msg.clone();
            m[0] = i;
            m
        })
        .collect();
    let mut i = 0;
    group.bench_function("sign", |b| {
        b.iter(|| {
            i = (i + 1) % msgs.len();
            s.sign(&mut sk, black_box(&msgs[i]))
        })
    });
    let sig = s.sign(&mut sk, &msg);
    group.bench_function("verify", |b| {
        b.iter(|| s.verify(black_box(&pk), black_box(&msg), black_box(&sig)))
    });
    group.finish();
}

fn schemes(c: &mut Criterion) {
    for_each_scheme!(bench_scheme, c);
}

fn bls_aggregation(c: &mut Criterion) {
    let msg = message(MSG_BYTES);
    let mut group = c.benchmark_group("bls12-381");
    for n in [100, 1000] {
        let committee = Committee::new(n, &msg);
        group.bench_function(format!("aggregate-{n}"), |b| {
            b.iter(|| black_box(&committee).aggregate())
        });
        let agg = committee.aggregate();
        group.bench_function(format!("verify-aggregate-{n}"), |b| {
            b.iter_batched(
                || agg.clone(),
                |a| committee.verify(&msg, &a),
                BatchSize::SmallInput,
            )
        });
    }
    group.finish();
}

criterion_group!(benches, schemes, bls_aggregation);
criterion_main!(benches);
