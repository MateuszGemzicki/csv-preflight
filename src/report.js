// F3: downloadable report (CSV and printable HTML).
import { serializeCsv } from './csv.js';

export const REPORT_COLUMNS = ['row', 'column', 'severity', 'code', 'message', 'rule', 'value'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Cells starting with = + - @ would run as formulas when the report is opened in Excel.
const safe = (v) => (/^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : v);

// Footer of the exports. The link carries UTM tags only; it holds no data from the checked file.
export const FOOTER_URL = 'https://csvpreflight.its01.com/?utm_source=report_footer&utm_medium=referral&utm_campaign=error_report';
export const FOOTER_TEXT = `Checked with CSV Preflight, free check: ${FOOTER_URL}`;

export function reportCsv(issues) {
  // The footer is the last row. It has the same number of columns, so parsers keep working; the text is in "message".
  const footer = REPORT_COLUMNS.map((c) => (c === 'message' ? FOOTER_TEXT : ''));
  return serializeCsv([REPORT_COLUMNS, ...issues.map((i) => REPORT_COLUMNS.map((c) => safe(i[c] ?? ''))), footer]);
}

// Import readiness, the one-line answer at the top of the page and of the report.
export function readiness(issues) {
  const n = (k) => issues.filter((i) => i.severity === k).length;
  const critical = n('critical'); const warning = n('warning');
  if (critical) return { level: 'blocked', label: 'Fix first', text: `${critical} critical problem${critical === 1 ? '' : 's'}: the import would break a rule or write damaged values.` };
  if (warning) return { level: 'review', label: 'Review first', text: `No critical problems, ${warning} warning${warning === 1 ? '' : 's'} to look at before you import.` };
  return { level: 'ready', label: 'Ready to import', text: 'No problems found by the checks this tool knows.' };
}

export const SHARE_URL = 'https://csvpreflight.its01.com/?ref=share';

// One short, plain-text line a person can paste into a chat or a post. It holds counts only: no file name, no cell value.
export function shareText(result) {
  const n = (k) => result.issues.filter((i) => i.severity === k).length;
  const v = readiness(result.issues);
  return `I checked my Shopify product CSV before import with CSV Preflight: ${v.label.toLowerCase()} (${n('critical')} critical, ${n('warning')} warnings). The file stays in the browser. ${SHARE_URL}`;
}

export function reportHtml(result, fileName = 'file') {
  const s = result.summary;
  const verdict = readiness(result.issues);
  const counts = ['critical', 'warning', 'info'].map((k) => [k, result.issues.filter((i) => i.severity === k).length]);
  const rows = result.issues.map((i) => `<tr class="${esc(i.severity)}"><td>${esc(i.row || '')}</td><td>${esc(i.column)}</td><td>${esc(i.severity)}</td><td>${esc(i.message)}</td><td>${esc(i.rule)}</td><td><code>${esc(i.value)}</code></td></tr>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>CSV Preflight report</title>
<style>body{font:14px system-ui,sans-serif;margin:2rem;max-width:70rem}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:.3rem .5rem;text-align:left;vertical-align:top}.critical td:nth-child(3){color:#b00020;font-weight:600}.warning td:nth-child(3){color:#9a6700}code{word-break:break-all}.verdict{font-size:1.1rem;margin:1rem 0}.print{font:inherit;padding:.4rem .8rem;cursor:pointer}thead{display:table-header-group}tr{break-inside:avoid}footer{margin-top:1.5rem;color:#555;font-size:.85rem}@media print{.print{display:none}body{margin:1cm}}</style>
<h1>CSV Preflight report</h1>
<p class="verdict"><strong>${esc(verdict.label)}.</strong> ${esc(verdict.text)}</p>
<p><button class="print" type="button" onclick="window.print()">Print or save as PDF</button></p>
<p>File: <strong>${esc(fileName)}</strong> · ${esc(s.kind)} · ${s.rows ?? 0} data rows · ${s.columns ?? 0} columns · encoding ${esc(s.encoding)} · delimiter ${esc(JSON.stringify(s.delimiter ?? ''))} · line endings ${esc(s.lineEndings)}</p>
<p>${counts.map(([k, n]) => `${n} ${k}`).join(' · ')}. The file was checked in your browser and was not uploaded. ${esc(new Date().toISOString().slice(0, 10))}.</p>
<table><thead><tr><th>Row</th><th>Column</th><th>Severity</th><th>Problem</th><th>Rule</th><th>Value</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No problems found.</td></tr>'}</tbody></table>
<p class="made">Checked with <a href="${SHARE_URL}">CSV Preflight</a>, a free browser check for Shopify product CSV files.</p>
<footer>Checked with CSV Preflight, free check: <a href="${esc(FOOTER_URL)}">csvpreflight.its01.com</a></footer></html>`;
}
