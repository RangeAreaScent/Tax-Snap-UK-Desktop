# Tax Snap (UK) — Desktop

Fast **offline** lookup for UK tax practitioners — Acts, HMRC Manuals, and
HMRC Rates & Allowances — bundled into a single native app.

- **10,920** Act sections (legislation.gov.uk, OGL v3.0)
- **16,470** HMRC Manual pages (gov.uk/hmrc-internal-manuals, OGL v3.0)
- **222** rate rows curated from HMRC publications
- Built-in calculators: Income Tax + NIC take-home, SDLT, VAT, CGT
- Works completely offline — no telemetry, no account, no cloud

Built with **Tauri 2 + React 19 + TypeScript + Rust + SQLite (FTS5)**.

## Install

Pre-built binaries are published on the [Releases](../../releases) page.

- **macOS** — `.dmg` (Apple Silicon / Intel universal)
- **Windows** — `.msi` (x64)

## Develop

```bash
npm install
npm run tauri dev      # native window with hot reload
npm test               # vitest (59 unit tests on calculators)
npx tsc --noEmit       # type check
cd src-tauri && cargo test
```

## Build from source

```bash
# macOS (universal binary)
rustup target add x86_64-apple-darwin
npm run tauri build -- --target universal-apple-darwin

# Windows (must run on a Windows host)
npm run tauri build
```

## Data sources

All public-sector content is used under the **Open Government Licence v3.0**.
Full source map, scraping pipeline, and rebuild procedure are documented in
[HANDOFF.md §5](HANDOFF.md).

| Source | Content | Licence |
|---|---|---|
| legislation.gov.uk | 11 Acts (ITA 2007, ITTOIA 2005, ITEPA 2003, CTA 2009/2010, CAA 2001, TCGA 1992, VATA 1994, IHTA 1984, TMA 1970, FA 2025) | OGL v3.0 |
| gov.uk / HMRC Internal Manuals | 10 manuals (BIM, CFM, CG, CIS, EIM, IHTM, PAYE, PIM, SAM, VATGPB) | OGL v3.0 |
| HMRC rate publications | Curated rates JSON (manual entry, every row linked to its source) | OGL v3.0 |

## Privacy

Tax Snap (UK) runs entirely on your device. No personal data leaves the app.
See [PRIVACY.md](PRIVACY.md).

## Licence

Source-available for transparency and audit — **not open-source**.
A purchased licence key (Lemon Squeezy) is required to use the compiled app.
See [LICENSE.md](LICENSE.md) for full terms.

Bundled tax content: © Crown copyright, used under the
[Open Government Licence v3.0](http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
