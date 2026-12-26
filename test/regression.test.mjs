// ITS-782: regression suite on 20 synthetic CSV files (encodings, delimiters, BOM, line endings, empty columns, quotes).
// Every file is built byte by byte by test/fixtures/regression/generate.mjs. No real shop data, no personal data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkFile, readTable } from '../src/index.js';

const dir = new URL('./fixtures/regression/', import.meta.url);
const NAMES = readdirSync(dir).filter((n) => n.endsWith('.csv')).sort();

// level: expected readiness. codes: issue codes that must be present. only: the exact set of codes (the file has no other problem).
const CASES = {
  '01-utf8-comma-clean.csv': { level: 'ready', only: [], meta: { encoding: 'utf-8', delimiter: ',', lineEndings: 'LF', rows: 4, columns: 9 } },
  '02-utf8-bom.csv': { level: 'ready', only: ['bom'], meta: { encoding: 'utf-8', delimiter: ',', lineEndings: 'LF', rows: 4, columns: 9 }, firstHeader: 'Title' },
  '03-windows1250-polish.csv': { level: 'blocked', only: ['encoding'], meta: { encoding: 'windows-1250', rows: 2 }, text: ['Kubek ceramiczny łódź', 'Świeca zapachowa', 'Żółć'] },
  '04-windows1252-french.csv': { level: 'blocked', only: ['encoding'], meta: { encoding: 'windows-1252', rows: 2 }, text: ['Café crème', 'Thé à la menthe', 'Maison Étoile'] },
  '05-utf16le-bom.csv': { level: 'blocked', only: ['bom', 'encoding'], meta: { encoding: 'utf-16le', delimiter: ',', rows: 4, columns: 9 }, firstHeader: 'Title' },
  '06-semicolon-delimiter.csv': { level: 'ready', only: [], meta: { delimiter: ';', rows: 4, columns: 9 } },
  '07-tab-delimiter.csv': { level: 'ready', only: [], meta: { delimiter: '\t', rows: 4, columns: 9 } },
  '08-pipe-delimiter.csv': { level: 'ready', only: [], meta: { delimiter: '|', rows: 4, columns: 9 } },
  '09-crlf-line-endings.csv': { level: 'review', only: ['line-endings'], meta: { lineEndings: 'CRLF', rows: 4, columns: 9 } },
  '10-cr-only-line-endings.csv': { level: 'review', only: ['line-endings'], meta: { lineEndings: 'CR', rows: 4, columns: 9 } },
  '11-mixed-line-endings.csv': { level: 'review', only: ['line-endings'], meta: { lineEndings: 'mixed', rows: 3, columns: 9 } },
  '12-mojibake-utf8.csv': { level: 'blocked', only: ['mojibake'], meta: { encoding: 'utf-8', rows: 2 } },
  '13-quoted-commas-newlines-quotes.csv': { level: 'review', only: ['sku-without-option'], meta: { rows: 3, columns: 6 } },
  '14-unterminated-quote.csv': { level: 'blocked', codes: ['unterminated-quote'], meta: { columns: 6 } },
  '15-empty-columns.csv': { level: 'review', only: ['blank-header', 'sku-without-option'], meta: { rows: 2, columns: 7 } },
  '16-empty-rows.csv': { level: 'ready', only: ['empty-rows'], meta: { columns: 9 }, nonBlankRows: 5 },
  '17-preamble-lines.csv': { level: 'review', only: ['preamble'], meta: { rows: 4, columns: 9, headerRow: 3 } },
  '18-duplicate-header-extra-columns.csv': { level: 'review', only: ['extra-columns', 'duplicate-header', 'sku-without-option', 'unmapped-columns'], meta: { rows: 2, columns: 6 } },
  '19-excel-damage.csv': { level: 'blocked', codes: ['scientific-notation', 'identifier-as-date', 'thousands-separator', 'leading-zero-loss'], meta: { rows: 3, columns: 6 } },
  '20-money-formats.csv': { level: 'blocked', only: ['money-format'], meta: { rows: 4, columns: 6 }, count: { 'money-format': 6 } },
};

test('the suite covers exactly the 20 fixture files', () => {
  assert.equal(NAMES.length, 20);
  assert.deepEqual(NAMES, Object.keys(CASES).sort());
});

for (const name of NAMES) {
  test(`fixture ${name}`, () => {
    const c = CASES[name];
    const bytes = readFileSync(new URL(name, dir));
    const r = checkFile(bytes, name);
    const codes = new Set(r.issues.map((i) => i.code));
    assert.equal(r.readiness.level, c.level, `readiness: ${[...codes]}`);
    if (c.only) assert.deepEqual([...codes].sort(), [...c.only].sort());
    for (const code of c.codes ?? []) assert.ok(codes.has(code), `missing ${code}; got ${[...codes]}`);
    for (const [k, v] of Object.entries(c.meta)) assert.equal(r.summary[k], v, `summary.${k}`);
    for (const [code, n] of Object.entries(c.count ?? {})) assert.equal(r.issues.filter((i) => i.code === code).length, n, code);
    const table = readTable(new Uint8Array(bytes), name);
    if (c.firstHeader) assert.equal(table.rows[0][0], c.firstHeader, 'BOM must not stay in the first header');
    for (const t of c.text ?? []) assert.ok(table.rows.flat().includes(t), `decoded text ${t}`);
    if (c.nonBlankRows) assert.equal(table.rows.filter((r) => r.some((x) => x.trim() !== '')).length, c.nonBlankRows);
  });
}

test('quoted cells keep commas, line breaks and doubled quotes', () => {
  const t = readTable(new Uint8Array(readFileSync(new URL('13-quoted-commas-newlines-quotes.csv', dir))), 'x.csv');
  assert.equal(t.rows[1][2], 'Holds 400 ml, "dishwasher safe"');
  assert.equal(t.rows[2][2], 'Line one\nline two\nline three');
  assert.equal(t.rows[3][0], 'Poster "Sunrise"');
});

test('unterminated quote is reported with the row problems it causes', () => {
  const r = checkFile(readFileSync(new URL('14-unterminated-quote.csv', dir)), 'x.csv');
  assert.equal(r.summary.rows, 1, 'the rest of the file is swallowed into one cell');
});

test('three-letter SKU prefixes are not dates (regression: MUG-01 was "identifier-as-date")', () => {
  const run = (sku) => checkFile(Buffer.from(`Title,URL handle,SKU\nA,a,${sku}\nB,b,X1\n`), 'x.csv').issues.filter((i) => i.code === 'identifier-as-date').length;
  for (const sku of ['MUG-01', 'LED-3', 'ABC-12', 'AB-12']) assert.equal(run(sku), 0, sku);
  for (const sku of ['SEP-5', 'sep-5', '1-2', '5-SEP', 'MAR-01']) assert.equal(run(sku), 1, sku);
});

test('empty file and header-only file are not "ready to import" (regression)', () => {
  const empty = checkFile(Buffer.from(''), 'e.csv');
  assert.equal(empty.readiness.level, 'blocked');
  assert.ok(empty.issues.some((i) => i.code === 'empty-file'));
  const headerOnly = checkFile(Buffer.from('Title,URL handle\n'), 'h.csv');
  assert.notEqual(headerOnly.readiness.level, 'ready');
  assert.ok(headerOnly.issues.some((i) => i.code === 'no-data-rows'));
});
