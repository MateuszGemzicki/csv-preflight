import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { checkFile } from '../src/index.js';

const f = (n) => new URL(`./fixtures/${n}`, import.meta.url);
const cli = new URL('../bin/csv-preflight.js', import.meta.url).pathname;

test('clean file has no critical problems', () => {
  const r = checkFile(readFileSync(f('clean-products.csv')), 'clean-products.csv');
  assert.equal(r.buckets.critical.length, 0);
});
test('damaged file reports critical problems', () => {
  const r = checkFile(readFileSync(f('excel-damaged.csv')), 'excel-damaged.csv');
  assert.ok(r.buckets.critical.length > 0);
  assert.equal(r.readiness.level, 'blocked');
});
test('xlsx is read', () => {
  const r = checkFile(readFileSync(f('supplier.xlsx')), 'supplier.xlsx');
  assert.equal(r.summary.kind, 'xlsx');
});
test('cli exit codes', () => {
  const run = (...a) => spawnSync('node', [cli, ...a], { encoding: 'utf8' });
  assert.equal(run(f('clean-products.csv').pathname).status, 0);
  assert.equal(run(f('excel-damaged.csv').pathname).status, 1);
  assert.equal(run(f('excel-damaged.csv').pathname, '--fail-on', 'never').status, 0);
  assert.equal(run().status, 2);
  assert.ok(JSON.parse(run(f('excel-damaged.csv').pathname, '--format', 'json').stdout).issues.length > 0);
});
