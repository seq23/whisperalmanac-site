// Search Readiness i3, i10: the "nothing paid" rule is read by code, not just written down.
// The router is a thin call to the shared free reader (search-loop/free-reader) on the model plan;
// these cases run the REAL reader with a stub plan and a stub fetch, never a live model.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(join(root, f), 'utf8');

// CI runs `node --test` with no install step, so the reader is installed from the lock file here
// when it is missing (a missing reader must fail this file, never skip it).
if (!existsSync(join(root, 'node_modules/search-loop/package.json'))) {
  execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: root, stdio: 'ignore' });
}
const { routing, chat, PLAN_KIND, PaidCostError } = await import('../scripts/lib/llm-router.mjs');
const { resetFreeReader, checkFree, PLAN_URL, OPENROUTER_MODELS } = await import('search-loop/free-reader');

const FREE = 'vendor/free-model:free';
const PLAN = () => ({
  version: 1, cooldownMinutes: 5, geminiKeyPool: ['GEMINI_TEST_KEY'],
  lanes: { gemini_free: { pay: 'free' }, openrouter_free: { pay: 'free' }, claude_api: { pay: 'capped' } },
  models: { gemini_free: ['gemini-test-flash'], openrouter_free: [FREE], workers_ai: '@cf/test/model' },
  kinds: { 4: { name: 'public_bulk', order: [{ lane: 'gemini_free' }, { lane: 'openrouter_free' }, { lane: 'claude_api' }] } },
});
const ENV = { GEMINI_TEST_KEY: 'g', OPENROUTER_API_KEY: 'o' };
const MSG = [{ role: 'user', content: 'TEST hi' }];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const answer = (extra = {}) => json({ choices: [{ message: { content: 'ok' } }], ...extra });
// A stub fetch that records every call and answers by URL.
const stub = (route) => { const calls = []; const f = async (url, init) => { calls.push(String(url)); return route(String(url), init); }; f.calls = calls; return f; };

beforeEach(() => resetFreeReader({ plan: true }));

test('CLAUDE.md says nothing paid and points at the cost doc', () => {
  assert.match(read('CLAUDE.md'), /nothing paid/i);
  assert.ok(existsSync(join(root, 'docs/cost/zero-paid-llm.md')));
  assert.match(read('docs/cost/zero-paid-llm.md'), /nothing paid/i);
});

test('config/llm_routing.json: max_cost_usd 0, no paid fallback, no model list of its own', () => {
  const cfg = JSON.parse(read('config/llm_routing.json'));
  assert.equal(cfg.policy.max_cost_usd, 0);
  assert.equal(cfg.policy.paid_fallback, false);
  assert.ok(!('models' in cfg), 'the model plan is the only model list');
  assert.deepEqual(routing(), { kind: 4, maxCostUsd: 0 });
  assert.equal(PLAN_KIND, 4);
});

test('the router refuses a model list coming back, a non-zero cost cap or a paid fallback', () => {
  const ok = { policy: { max_cost_usd: 0, paid_fallback: false } };
  assert.equal(routing(JSON.stringify(ok)).kind, 4);
  assert.throws(() => routing(JSON.stringify({ ...ok, models: [{ id: 'a/b:free' }] })), /MODEL_LIST_NOT_ALLOWED/);
  assert.throws(() => routing(JSON.stringify({ policy: { max_cost_usd: 1, paid_fallback: false } })), /PAID_MODEL/);
  assert.throws(() => routing(JSON.stringify({ policy: { max_cost_usd: 0, paid_fallback: true } })), /PAID_MODEL/);
});

test('the router answers from the plan, kind 4, first $0 lane', async () => {
  const fetchImpl = stub(() => answer());
  const r = await chat(MSG, { env: ENV, fetchImpl, plan: PLAN() });
  assert.deepEqual(r, { model: 'gemini-test-flash', lane: 'gemini_free', text: 'ok' });
  assert.equal(fetchImpl.calls.length, 1);
});

test('every $0 lane down is NAMED STOP [NO_FREE_MODEL]; the capped lane is never called', async () => {
  const fetchImpl = stub(() => json({ error: { message: 'down' } }, 500));
  await assert.rejects(chat(MSG, { env: ENV, fetchImpl, plan: PLAN() }), /NAMED STOP \[NO_FREE_MODEL\]/);
  assert.ok(fetchImpl.calls.length >= 2, 'both $0 lanes were tried');
  assert.ok(fetchImpl.calls.every((u) => !/anthropic/.test(u)));
});

test('no key is NAMED STOP [FREE_MODEL_KEY_MISSING] with no model call', async () => {
  const fetchImpl = stub(() => answer());
  await assert.rejects(chat(MSG, { env: {}, fetchImpl, plan: PLAN() }), /NAMED STOP \[FREE_MODEL_KEY_MISSING\]/);
  assert.deepEqual(fetchImpl.calls, []);
});

test('a plan that cannot be read is NAMED STOP [MODEL_PLAN_UNREADABLE], never a default list', async () => {
  const fetchImpl = stub((url) => (url === PLAN_URL ? new Response('gone', { status: 500 }) : answer()));
  await assert.rejects(chat(MSG, { env: ENV, fetchImpl }), /NAMED STOP \[MODEL_PLAN_UNREADABLE\]/);
  assert.deepEqual(fetchImpl.calls, [PLAN_URL]);
});

test('a reported cost, or an answer from a model off the plan, throws PaidCostError', async () => {
  const env = { OPENROUTER_API_KEY: 'o' };
  await assert.rejects(chat(MSG, { env, fetchImpl: stub(() => answer({ usage: { cost: 0.002 } })), plan: PLAN() }), PaidCostError);
  resetFreeReader();
  await assert.rejects(chat(MSG, { env, fetchImpl: stub(() => answer({ model: 'openai/gpt-paid' })), plan: PLAN() }), PaidCostError);
});

test('the check fails when OpenRouter pricing cannot be read or a plan model turned paid; never free', async () => {
  const plan = JSON.stringify(PLAN());
  const pricingDown = stub((url) => (url === PLAN_URL ? new Response(plan) : new Response('x', { status: 503 })));
  const down = await checkFree({ kind: PLAN_KIND, fetchImpl: pricingDown, planUrl: PLAN_URL });
  assert.equal(down.ok, false);
  assert.match(down.problems.join(' '), /\$0 is not proven/);
  resetFreeReader({ plan: true });
  const paid = stub((url) => (url === PLAN_URL ? new Response(plan) : json({ data: [{ id: FREE, pricing: { prompt: '0.000001', completion: '0' } }] })));
  const turned = await checkFree({ kind: PLAN_KIND, fetchImpl: paid, planUrl: PLAN_URL });
  assert.equal(turned.ok, false);
  assert.match(turned.problems.join(' '), /not \$0/);
  resetFreeReader({ plan: true });
  const free = stub((url) => (url === PLAN_URL ? new Response(plan) : json({ data: [{ id: FREE, pricing: { prompt: '0', completion: '0' } }] })));
  assert.equal((await checkFree({ kind: PLAN_KIND, fetchImpl: free, planUrl: PLAN_URL })).ok, true);
  assert.ok(pricingDown.calls.includes(OPENROUTER_MODELS));
});

test('the router lists no model of its own', () => {
  const src = read('scripts/lib/llm-router.mjs');
  assert.doesNotMatch(src, /:free['"]|gemini-\d|nemotron|gemma/i);
  assert.match(src, /from 'search-loop\/free-reader'/);
});

test('no file but the shared reader names a model endpoint', () => {
  const ENDPOINT = /openrouter\.ai\/api|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.mistral\.ai|api\.groq\.com/;
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { if (['node_modules', '.git'].includes(n)) continue; const p = join(d, n); statSync(p).isDirectory() ? walk(p) : /\.(m?js|ya?ml|html|json)$/.test(n) && files.push(p); } };
  for (const d of ['scripts', 'src', 'public', '.github', 'config']) if (existsSync(join(root, d))) walk(join(root, d));
  const hits = files.map((f) => relative(root, f)).filter((f) => ENDPOINT.test(read(f)));
  assert.deepEqual(hits, []);
});
