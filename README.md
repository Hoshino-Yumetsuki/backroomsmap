# Backrooms Map

A Vue 3 + Vite static application and TypeScript data pipeline for exploring paths through a community-built Backrooms graph. This is an unofficial Backrooms community fan work; paths are derived from archived community material and are not guaranteed to be 100% accurate.

## Setup

Requires Node.js 24 or newer and Yarn 4.17.1 through Corepack.

```sh
corepack enable
yarn install --immutable
```

Start Vite locally or build the static application:

```sh
yarn dev
yarn build
yarn preview
```

`yarn dev` first validates and syncs `data/output/graph.json` into Vite's public assets, then starts the development server. `yarn build` verifies graph parity, syncs the graph, type-checks the application, and creates the static production bundle. Always open the exact URL printed by Vite; another SPA dev server may return its `index.html` for `/data/graph.json`.

## GitHub Pages

Pushes to `main` and manual runs of the **Deploy to GitHub Pages** workflow build and publish `dist/` to [https://hoshino-yumetsuki.github.io/backroomsmap/](https://hoshino-yumetsuki.github.io/backroomsmap/). In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The workflow injects the Pages base path automatically and requires no SSH key, personal access token, or deployment branch.

## Data and route commands

```sh
yarn crawl [--force] [--concurrency 8] [--limit N]
yarn data:build [--crawled-only]
yarn data:run [--force] [--concurrency 8] [--limit N] [--crawled-only]
yarn data:sync
yarn path <source> <target> [--safest]
yarn parity
```

- `crawl` refreshes cached source pages in `data/raw/`.
- `data:build` parses that cache and writes `data/output/graph.json` plus `build-report.json`.
- `data:run` performs crawl, build, and sync in sequence.
- `data:sync` validates and atomically copies `data/output/graph.json` to `public/data/graph.json`.
- `path` uses the generated output graph. The default minimizes hops; `--safest` minimizes the weighted transition, survival-difficulty, and entity risk cost.
- `parity` semantically compares the generated output graph with the checked-in `tests/baseline/graph.json` migration artifact. JSON ordering and precomputed node positions are not parity requirements.

`data/raw/` is the durable crawl cache, `data/output/` is regenerated pipeline output, and `public/data/graph.json` is the checked-in static asset served by Vite. Do not hand-edit either generated graph; rebuild and sync them from the cached corpus. Baseline JSON files under `tests/baseline/` remain checked in for migration review and `yarn parity`.

## Routing behavior

The application offers **shortest** (`fewest_hops`) and **safest** routes. Safest routing minimizes the graph's risk cost rather than promising a risk-free path. Hard avoidance constraints remove matching nodes or edges from consideration: explicit avoided nodes, deadzones, class 4/5 high-risk levels, unknown/pending/external levels, text-only low-confidence transitions, and one-way transitions. If an endpoint itself violates a selected constraint, the request is rejected; if constraints disconnect an otherwise reachable route, the result reports a filtered disconnection.

## Parity-correction policy

Any discrepancy between the Python baseline and TypeScript output must be classified as one of:

1. An intentional, reviewed correction backed by a focused TypeScript fixture/test.
2. A TypeScript port defect that must be fixed before removal.
3. A known parser ambiguity explicitly documented in the build/parity report.

No unexplained drift is acceptable. Review uses semantic normalized comparison over the same cached corpus, including raw/parsed counts, parsed fields and transition targets, evidence and edge metadata, deduplicated methods, graph statistics, and fixed shortest/safest route totals; byte-identical JSON ordering is not required. Reviewed parser ambiguities are recorded in `src/pipeline/parity-allowlist.ts` with their source page, direction, classification, and rationale.

## Checks

```sh
yarn check
yarn parity
```
