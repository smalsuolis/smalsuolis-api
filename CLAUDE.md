# smalsuolis-api — Claude notes

## Running locally

- Node 20 is required; the machine default may be newer: `export PATH="/opt/homebrew/opt/node@20/bin:$PATH"` (husky hooks fail otherwise).
- `yarn dc:up`, then `yarn dev`. Tests: `yarn test`.

## Checks (each added after a real miss)

- **Integration sources move without notice — check that each integration actually ran, not only that the API is up.**
  Every app row records `last_run_at` / `last_run_error`; `GET /integrations/last-update` shows them per app.
  A source that answers `200` with an HTML page instead of the file fails as e.g. `invalid signature: 0x6f64213c` (`<!do`).
  Example (2026-12-07): lkmp.alisas.lt was rebuilt, `/static/lkmp-data.geojson.zip` started returning the SPA HTML,
  and felling permits (miskoKirtimai) had not updated since 2026-11-12. New source: `/static/mvis-lk-data.geojson.zip`.
  When changing a source, run the integration locally against the real file and confirm a second run updates
  (not inserts) the same `externalId`s.
