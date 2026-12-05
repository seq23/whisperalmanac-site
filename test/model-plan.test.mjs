// One model plan (boss-os chains.json): no model id or direct provider call outside model-plan.allow.json.
// search-loop's model-call-check scans the tracked code and config; any hit outside the allowlist,
// an unreadable allowlist, a stale glob or zero files scanned fails this test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = fileURLToPath(new URL('../node_modules/search-loop/bin/model-call-check.mjs', import.meta.url));

test('every model call goes through the model plan', () => {
  const r = spawnSync(process.execPath, [bin], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /^MODEL_CALL_CHECK_OK .*scanned [1-9]\d* files/m);
});
