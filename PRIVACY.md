# Privacy Policy

**Tax Snap (UK)** — last updated 2026-06-23

## Summary

Tax Snap (UK) is a fully offline desktop application. It does **not** collect,
transmit, or share any personal data. There is no account, no server, and no
telemetry.

## What stays on your device

Everything. The app reads from a bundled SQLite database and writes only to
your local application support directory:

- **Favourites, collections, and notes** — stored in a local SQLite database
  (`store.db`).
- **Recently viewed history** — last 20 items, stored locally.
- **Licence key** (if entered) — stored locally for offline validation.
- **Preferences** (theme, default tab, font size, etc.) — stored locally.

The exact location depends on your operating system:

- **macOS**: `~/Library/Application Support/com.ryan.taxsnapuk.mac/`
- **Windows**: `%APPDATA%\com.ryan.taxsnapuk.mac\`

You can delete this directory at any time to reset the app to a clean state.

## What we do not do

- We do **not** log searches, lookups, or any usage events.
- We do **not** make outbound network requests from within the app. The only
  network use is when you explicitly click an "Open on legislation.gov.uk" or
  "Open on HMRC" link, which opens your default browser (outside the app) and
  is governed by that website's own privacy policy.
- We do **not** collect crash reports or analytics.
- We do **not** sync data between devices. Your data does not leave your
  machine.

## Licence key validation

If you purchase a licence, the key is stored locally and validated
mathematically against an embedded public key — no network call is made. The
purchase itself is processed by **Lemon Squeezy**, whose privacy policy
applies to that transaction; we receive only the licence key from them and do
not see your payment details.

## Third-party data sources

The app bundles public-sector content from **legislation.gov.uk** and
**gov.uk/hmrc-internal-manuals**, used under the Open Government Licence v3.0.
This is read-only reference content shipped with the app — no live calls are
made to those services from the app.

## Children

The app is not directed to children under 16 and does not knowingly collect
any information from anyone.

## Changes

Any future change to this policy will be published in this file in the
project repository. The "last updated" date above will reflect the change.

## Contact

For privacy questions, open an issue on the
[project repository](https://github.com/RangeAreaScent/Tax-Snap-UK-Desktop).
