# whisperalmanac-site

The website for the Whisper Almanac YouTube channel: a static Workers-assets site (`public/`) with a
redirect Worker (`src/index.js`). How it deploys and what each workflow does: `README.md`.

- Fast check (CI runs exactly this): `node scripts/validate-site.mjs && node --test test/*.test.mjs`
- Identity: `config/entity.json` is the one definition. Every page's Organization JSON-LD must match it,
  and the validator fails if one drifts.
- Nothing paid. No paid model, API or service. Any model call goes through `scripts/lib/llm-router.mjs`,
  a thin call to the shared reader `search-loop/free-reader`: the model plan (boss-os
  `src/shared/models/chains.json`, kind 4), $0 lanes only. `config/llm_routing.json` lists no models
  (`docs/cost/zero-paid-llm.md`). `test/zero-paid.test.mjs` enforces it.
- Never commit an address, key or secret. Workflows read `GSC_SERVICE_ACCOUNT_JSON` from Actions secrets.

## Docs first

Before using a library, framework, API or cloud service, read its current official docs for the version in this repo's lockfile or pins: the vendor's docs site, its `llms.txt` or `--help`; for Anthropic and Claude docs, the Claude Docs MCP when it is connected. Never write against memory of an API. Cite the doc URL in the PR body.
