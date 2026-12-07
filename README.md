# dylanfesta.com

[![License: CC0-1.0](https://img.shields.io/badge/License-CC0_1.0-lightgrey.svg)](LICENSE)

Personal website for **Dylan Festa** — built with [Eleventy (11ty)](https://www.11ty.dev/), modern native CSS (5 switchable themes with Light/Dark mode), build-time $\text{KaTeX}$ math, and **Rust + WebAssembly (`egui`)** interactive demos.

## Quick Start

```bash
# 1. Build the Rust -> WebAssembly demo bundle(s) (needed once, or after editing crates/*)
npm run build:wasm

# 2. Start the local Eleventy live-reload server (published root at http://localhost:8080/)
npm run dev

# Or preview the /alpha-version/ build (full draft content at http://localhost:8080/alpha-version/)
npm run dev:alpha
```

Sections listed under `wipSections` in `src/_data/site.yaml` show a "Work in Progress" placeholder on the published root site while rendering full draft content under `/alpha-version/`. Remove a section from `wipSections` when it is ready to go live.

### Native Rust Simulation Development

Every simulation crate in `crates/` can also run as a native Linux desktop window for fast iteration before compiling to WebAssembly:

```bash
cargo run -p poisson-spikes
```

## Common Updates

| Task | File to Edit |
| :--- | :--- |
| Edit Home bio & links | `src/index.md` and `src/_data/site.yaml` |
| Edit Research overview (with LaTeX) | `src/research.md` |
| Add or edit Publications | `src/_data/publications.yaml` |
| Add or edit Code / Packages | `src/_data/code.yaml` |
| Write a new Note | Add `src/notes/my-note.md` |
| Change default theme or graduate WIP sections to live | `src/_data/site.yaml` |
| Customize or add CSS themes | `src/assets/css/themes.css` |
| Add a new Rust + Wasm demo | Copy `crates/poisson-spikes` to `crates/<new-demo>`, run `npm run build:wasm`, and add `src/demos/<new-demo>.md` |

## Deploying on Cloudflare Pages

On every push to `main`, `.github/workflows/deploy.yml` compiles both the Rust WebAssembly crates (with Cargo caching) and Eleventy, publishing the ready-to-serve static files to the **`deploy`** branch.

In **Cloudflare Pages**:
1. Connect your GitHub repository `dylanfesta/dylanfesta.com`.
2. Set **Production branch** to `deploy`.
3. Leave **Build command** **empty** (already built by GitHub Actions).
4. Set **Build output directory** to `/`.
5. Attach custom domain `dylanfesta.com` — the published site is served at `https://dylanfesta.com/` (with WIP placeholders for sections in `wipSections`) while a synchronized alpha preview with full draft content is served at `https://dylanfesta.com/alpha-version/`.

## License

The website source code, templates, stylesheets, and interactive demos in this repository are released under the [CC0 1.0 Universal](LICENSE) public domain dedication.

**Exceptions:** Scientific publication PDFs (`src/assets/pdfs/`) and associated paper figures (`src/assets/img/`) are **not** covered by CC0. They remain subject to the respective licenses and copyright terms of their original journals, preprint servers (such as bioRxiv), and authors — please refer to each publication's DOI or publisher page for reuse terms. For papers published in non-open-access journals, please do not open or download the PDF unless you have access through a personal or institutional subscription.

## Acknowledgements

This work was supported in part by complimentary access to Google Antigravity and Gemini 4 Carbon to accelerate scientific workflows.
