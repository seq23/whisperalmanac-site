# Zero paid LLM — whisperalmanac.com

Owner policy: nothing paid. The site is static HTML. Nothing in this repository calls a model today.

| Call site | What it does | Models | Guard |
|---|---|---|---|
| `scripts/lib/llm-router.mjs` (no caller yet) | The only door to a model, if one is ever needed | the model plan's kind 4 (`public_bulk`, boss-os `src/shared/models/chains.json`), $0 lanes only, first to last, read by the shared reader `search-loop/free-reader` | `max_cost_usd` must be 0, `paid_fallback` false and `config/llm_routing.json` may list no models, or the router refuses to start; nothing answering is a named stop (`NO_FREE_MODEL`, `FREE_MODEL_KEY_MISSING`, `MODEL_PLAN_UNREADABLE`); a reported cost or an answer from a model off the plan throws `PaidCostError` |

`test/zero-paid.test.mjs` (run in CI) reads this file, the "nothing paid" line in `CLAUDE.md` and
`config/llm_routing.json`, and runs the real shared reader with a stub plan and a stub network. It fails
if any of them goes missing, if a model list comes back into the config, if a reported cost or an
off-plan model gets through, or if any file names a model endpoint (only the shared reader may).

The free list is the model plan's, not this repo's: change `models.gemini_free` or
`models.openrouter_free` in boss-os `src/shared/models/chains.json`. `npm run llm:check` confirms the
plan reads and kind 4's OpenRouter models are still listed at $0 (`--ping` also sends one marked TEST
read); an unreadable plan or a model turned paid fails it.
