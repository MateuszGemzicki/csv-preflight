#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { checkFile, reportCsv } from '../src/index.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
if (args.includes('-h') || args.includes('--help') || !args.length) {
  console.log(`csv-preflight <file.csv|file.xlsx>... [--format text|json|csv] [--fail-on critical|warning|never]

Checks a Shopify product CSV before import. The file is read locally and never sent anywhere.
Exit code: 0 ok, 1 problems at or above --fail-on (default: critical), 2 usage or read error.
Browser version: https://csvpreflight.its01.com/?utm_source=github&utm_medium=cli`);
  process.exit(args.length ? 0 : 2);
}
const format = opt('--format', 'text');
const failOn = opt('--fail-on', 'critical');
if (!['text', 'json', 'csv'].includes(format) || !['critical', 'warning', 'never'].includes(failOn)) { console.error('Bad option value. See --help.'); process.exit(2); }
let fail = false;
const out = [];
for (const file of args) {
  let res;
  try { res = checkFile(readFileSync(file), file); } catch (e) { console.error(`${file}: ${e.message}`); process.exit(2); }
  const { critical, warning } = res.buckets;
  if ((failOn !== 'never' && critical.length) || (failOn === 'warning' && warning.length)) fail = true;
  if (format === 'json') out.push({ file, readiness: res.readiness, summary: res.summary, issues: res.issues });
  else if (format === 'csv') out.push(reportCsv(res.issues));
  else {
    console.log(`${file}: ${res.readiness.label} — ${res.readiness.text}`);
    for (const i of res.issues.filter((x) => x.severity !== 'info')) console.log(`  ${i.severity.padEnd(8)} row ${i.row || '-'} ${i.column ? `[${i.column}] ` : ''}${i.message}`);
    // GitHub Actions annotations
    if (process.env.GITHUB_ACTIONS) for (const i of res.issues.filter((x) => x.severity !== 'info')) console.log(`::${i.severity === 'critical' ? 'error' : 'warning'} file=${file}::${i.message.replace(/[\r\n]/g, ' ')}`);
  }
}
if (format === 'json') console.log(JSON.stringify(out.length === 1 ? out[0] : out, null, 2));
if (format === 'csv') process.stdout.write(out.join(''));
process.exit(fail ? 1 : 0);
