# Quantum Atlas

Quantum Atlas suit la transition des blockchains vers les signatures post-quantiques. Le projet rassemble les changements annoncés par les réseaux, un modèle de coûts et des mesures réalisées sur des implémentations réelles.

[Consulter le site **Vers des blockchains post-quantiques**](https://noegng.github.io/quantum-atlas/)

## Explorer les résultats

- [État des lieux](docs/etat-des-lieux.md) — quels protocoles ont déjà évolué et quelles pistes restent à l’étude ?
- [Simuler un scénario](https://noegng.github.io/quantum-atlas/#/explorateur) — une transaction tient-elle dans un paquet ? Quel débit, quel stockage et quel temps de vérification faut-il prévoir ?
- [Vérifier les mesures](https://noegng.github.io/quantum-atlas/#/validation) — comment les estimations du modèle se comparent-elles aux résultats du banc de mesure ?

Les [sources](docs/sources.md), les [paramètres](params/) et le [journal de recherche](docs/journal.md) permettent de retrouver les hypothèses et les limites des comparaisons.

## Lancer le site en local

Le modèle Rust est compilé en WebAssembly pour le navigateur. Installer Rust avec rustup, Node.js 24 ou ultérieur et la version de wasm-bindgen indiquée dans [Cargo.toml](Cargo.toml).

```sh
git clone https://github.com/noegng/quantum-atlas.git
cd quantum-atlas
rustup show
cargo install wasm-bindgen-cli --version "=$(sed -n 's/^wasm-bindgen = "=\(.*\)"$/\1/p' Cargo.toml)" --locked
cd web
npm ci
npm run wasm
npm run dev
```

Depuis la racine du dépôt, lancer les tests avec `cargo test --locked --workspace`, puis `cd web && npm test` une fois le module WebAssembly compilé.

## Licence

[MIT](LICENSE)
