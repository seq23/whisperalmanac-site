// The only door to a language model in this repository (Search Readiness i3). Nothing calls a model
// today; anything that ever does goes through chat() here, and test/zero-paid.test.mjs fails the build
// if any other file names a model endpoint. Rules: config/llm_routing.json, docs/cost/zero-paid-llm.md.
//   - which models run is the model plan (boss-os src/shared/models/chains.json), read by the shared
//     free reader search-loop/free-reader: kind 4 (public_bulk, public page writing), $0 lanes only.
//     This file and config/llm_routing.json list no models of their own.
//   - max_cost_usd must be 0; a reported cost or an answer from a model off the plan throws PaidCostError
//
//   node scripts/lib/llm-router.mjs --check          the plan reads and kind 4's OpenRouter models are still $0
//   node scripts/lib/llm-router.mjs --check --ping   ...and one free model answers a marked TEST prompt
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { freeRead, checkFree, PaidCostError } from 'search-loop/free-reader';

export { PaidCostError };
export const PLAN_KIND = 4;
const CONFIG = new URL('../../config/llm_routing.json', import.meta.url);

/** The routing policy, refused unless the cost cap is 0, there is no paid fallback and no model list. */
export function routing(raw = readFileSync(CONFIG, 'utf8')) {
  const cfg = JSON.parse(raw);
  if (cfg.policy?.max_cost_usd !== 0) throw Error(`NAMED STOP [PAID_MODEL] max_cost_usd is ${cfg.policy?.max_cost_usd}, must be 0`);
  if (cfg.policy?.paid_fallback !== false) throw Error('NAMED STOP [PAID_MODEL] policy.paid_fallback must be false');
  // A model list here would be a second source of truth beside the plan: refused.
  if ('models' in cfg) throw Error('NAMED STOP [MODEL_LIST_NOT_ALLOWED] config/llm_routing.json lists models; the model plan (boss-os chains.json) is the only model list');
  return { kind: PLAN_KIND, maxCostUsd: 0 };
}

/**
 * One chat completion from the plan's kind 4, $0 lanes only. Returns { model, lane, text }.
 * Throws `NAMED STOP [<stop>]` (NO_FREE_MODEL, FREE_MODEL_KEY_MISSING, MODEL_PLAN_UNREADABLE, ...)
 * when nothing answered, and PaidCostError on any reported cost or off-plan model.
 */
export async function chat(messages, { env = process.env, fetchImpl = fetch, plan, read = freeRead, maxTokens, temperature } = {}) {
  const { kind } = routing();
  const r = await read({ kind, messages, env, fetchImpl, plan, maxTokens, temperature });
  if (!r.ok) throw Object.assign(Error(`NAMED STOP [${r.stop}] ${r.reason}`), { stop: r.stop });
  return { model: r.model, lane: r.lane, text: r.text };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--check')) {
  routing();
  const r = await checkFree({ kind: PLAN_KIND, ping: process.argv.includes('--ping') });
  console.log(`LLM_ROUTER_RECEIPT ${JSON.stringify({ ok: r.ok, ...r.receipt, problems: r.problems })}`);
  process.exit(r.ok ? 0 : 1);
}
