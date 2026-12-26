// F1: diagnostics of the raw file. Identifiers are text, always; nothing here "fixes" a value.
import { key, lookup, LIMITS, IDENTIFIERS } from './shopify.js';
import { suggestMapping } from './mapping.js';

export const issue = (row, column, severity, code, message, rule = '', value = '') => ({ row, column, severity, code, message, rule, value: String(value).slice(0, 120) });

const known = (cell) => lookup.high.has(key(cell)) || lookup.medium.has(key(cell));
const blank = (r) => !r || r.every((c) => String(c ?? '').trim() === '');

// Finds the header row (the file may have title lines above it) and cuts the data rows.
export function prepare(rows) {
  let headerIndex = 0;
  let best = -1;
  rows.slice(0, 12).forEach((r, i) => {
    const filled = r.filter((c) => String(c).trim() !== '');
    if (filled.length < 2) return;
    const score = filled.filter(known).length / filled.length;
    if (score > best + 1e-9 && score >= 0.3) { best = score; headerIndex = i; }
  });
  if (best < 0) {
    // No known column names (e.g. a supplier writing them in another language): the header is the first row as wide as the data.
    const widths = rows.slice(0, 12).map((r) => r.filter((c) => String(c).trim() !== '').length);
    const wide = Math.max(0, ...widths);
    headerIndex = Math.max(0, widths.findIndex((w) => w >= Math.max(2, Math.ceil(wide * 0.6))));
  }
  const headers = (rows[headerIndex] || []).map((h) => String(h ?? '').trim());
  while (headers.length && headers[headers.length - 1] === '') headers.pop();
  const data = rows.slice(headerIndex + 1);
  return { headerIndex, headers, data, firstRow: headerIndex + 2, preamble: rows.slice(0, headerIndex) };
}

const SCI = /^[+-]?\d(?:[.,]\d+)?[eE][+-]?\d+$/;
// Only real month abbreviations count: "MUG-01" or "LED-3" are ordinary SKUs, "SEP-5" is what Excel makes of a date.
const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)';
const DATEISH = [/^\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?$/, new RegExp(`^${MON}[-/ ]\\d{1,2}$`, 'i'), new RegExp(`^\\d{1,2}[-/ ]${MON}(?:[-/ ]\\d{2,4})?$`, 'i'), /^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/];
const BARCODE_LEN = new Set([8, 12, 13, 14]);

const letter = (i) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function diagnose(table) {
  const { rows, meta } = table;
  const issues = [];
  const summary = { kind: meta.kind, encoding: meta.encoding, delimiter: meta.delimiter, lineEndings: meta.lineEndings, bytes: meta.bytes };
  if (meta.error) {
    issues.push(issue(0, '', 'critical', 'unreadable', meta.error));
    return { summary, issues, prepared: prepare([]), mapping: [] };
  }
  if (meta.kind === 'csv' && !rows.some((r) => !blank(r))) {
    issues.push(issue(0, '', 'critical', 'empty-file', 'The file has no content. There is nothing to import.'));
    return { summary, issues, prepared: prepare([]), mapping: [] };
  }
  const prepared = prepare(rows);
  const { headers, data, firstRow, headerIndex } = prepared;
  const mapping = suggestMapping(headers, data);
  Object.assign(summary, { rows: data.length, columns: headers.length, headerRow: headerIndex + 1, sheet: meta.sheet });

  if (meta.kind === 'csv') {
    if (meta.bom) issues.push(issue(1, '', 'info', 'bom', 'The file starts with a UTF-8 byte-order mark. Shopify accepts it, but some tools show the first header with a stray character.'));
    if (meta.encoding !== 'utf-8' && !meta.bom || /utf-16|windows|iso/.test(meta.encoding)) {
      issues.push(issue(0, '', 'critical', 'encoding', `The file is not UTF-8 (detected ${meta.encoding}). Accented letters will be damaged on import.`, 'The file must be UTF-8 with LF line endings.'));
    }
    if (meta.mojibake) issues.push(issue(0, '', 'critical', 'mojibake', 'The text contains sequences such as "Ã©" or "â€™": it was saved as UTF-8 after being read with the wrong encoding. The damage is already in the file.'));
    if (meta.replacement) issues.push(issue(0, '', 'warning', 'replacement-char', 'The file contains the replacement character "�": some letters were lost before you got the file.'));
    if (meta.lineEndings === 'CRLF' || meta.lineEndings === 'CR' || meta.lineEndings === 'mixed') {
      issues.push(issue(0, '', 'warning', 'line-endings', `Line endings are ${meta.lineEndings}, Shopify expects LF.`, 'The file must be UTF-8 with LF line endings.'));
    }
    if (meta.unterminated) issues.push(issue(0, '', 'critical', 'unterminated-quote', 'A quoted value is never closed, so the rest of the file is read as one cell. Look for a stray " character.'));
    if (meta.bytes > LIMITS.fileBytes) issues.push(issue(0, '', 'critical', 'file-size', `The file is ${(meta.bytes / 1048576).toFixed(1)} MB; Shopify accepts at most 15 MB.`, 'Product CSV files are limited to 15 MB.'));
  }
  if (headerIndex > 0) issues.push(issue(1, '', 'warning', 'preamble', `${headerIndex} line(s) above the header row (the header was found on row ${headerIndex + 1}). They must be removed before import.`));

  // empty / ragged rows and extra columns
  const width = headers.length;
  let empty = 0;
  data.forEach((r, i) => {
    if (blank(r)) { empty++; return; }
    const filled = r.length;
    let last = filled;
    while (last > 0 && String(r[last - 1] ?? '').trim() === '') last--;
    if (last > width) issues.push(issue(firstRow + i, letter(width), 'warning', 'extra-columns', `The row has data in ${last} columns but the header has ${width}.`, '', r.slice(width).join(' | ')));
  });
  if (!data.some((r) => !blank(r))) issues.push(issue(0, '', 'warning', 'no-data-rows', 'The file has a header row but no product rows. Importing it changes nothing.'));
  if (empty) issues.push(issue(0, '', 'info', 'empty-rows', `${empty} empty row(s) in the data.`));
  const blankHeaders = headers.map((h, i) => [h, i]).filter(([h, i]) => h === '' && data.some((r) => String(r[i] ?? '').trim() !== ''));
  for (const [, i] of blankHeaders) issues.push(issue(firstRow - 1, letter(i), 'warning', 'blank-header', 'A column has data but no header name.'));
  const seen = new Map();
  headers.forEach((h, i) => { if (h && seen.has(key(h))) issues.push(issue(firstRow - 1, h, 'warning', 'duplicate-header', `Column "${h}" appears twice (columns ${letter(seen.get(key(h)))} and ${letter(i)}).`)); else seen.set(key(h), i); });

  excelDamage(prepared, mapping, meta, issues);
  return { summary, issues, prepared, mapping };
}

function excelDamage({ headers, data, firstRow, headerIndex }, mapping, meta, issues) {
  const cellMeta = meta.cells || new Map();
  const idCols = mapping.filter((m) => IDENTIFIERS.includes(m.target) && m.target !== 'URL handle' || m.target === 'URL handle');
  for (const m of idCols) {
    const values = data.map((r) => String(r[m.index] ?? '').trim());
    const filled = values.filter(Boolean);
    const name = headers[m.index];
    values.forEach((v, i) => {
      if (!v) return;
      const row = firstRow + i;
      const typed = cellMeta.get(`${headerIndex + 1 + i},${m.index}`);
      if (SCI.test(v)) issues.push(issue(row, name, 'critical', 'scientific-notation', `"${v}" is scientific notation: Excel turned a long number into an approximation and the digits are gone.`, 'Treat identifiers as text; re-export the supplier sheet with the column formatted as Text.', v));
      else if (typed?.type === 'date' || (m.target !== 'URL handle' && DATEISH.some((re) => re.test(v)) && !/^\d{4}-\d{2}-\d{2}$/.test(v) || (typed?.type === 'date'))) issues.push(issue(row, name, 'critical', 'identifier-as-date', `"${v}" looks like a date: Excel may have converted an identifier such as 1-2 or SEP-5.`, '', v));
      else if (typed?.type === 'number' && m.target !== 'URL handle') {
        const digits = v.replace(/\D/g, '').length;
        if (digits > 15) issues.push(issue(row, name, 'critical', 'number-precision', `Stored as a number with ${digits} digits: Excel keeps only 15 significant digits.`, '', v));
        else issues.push(issue(row, name, 'info', 'identifier-is-number', 'Stored as a number, not text: leading zeros (if there were any) cannot be recovered from the file.', '', v));
      }
    });
    if (m.target === 'Barcodes') {
      const bad = values.map((v, i) => [v, i]).filter(([v]) => /^\d+$/.test(v) && !BARCODE_LEN.has(v.length));
      for (const [v, i] of bad) issues.push(issue(firstRow + i, name, 'warning', 'leading-zero-loss', `Possible leading-zero loss: a ${v.length}-digit barcode (UPC/EAN have 8, 12, 13 or 14 digits).`, '', v));
    } else if (m.target === 'SKU' && filled.length >= 3) {
      const lengths = new Map();
      for (const v of filled) if (/^\d+$/.test(v)) lengths.set(v.length, (lengths.get(v.length) || 0) + 1);
      const numeric = [...lengths.values()].reduce((a, b) => a + b, 0);
      const zeros = filled.filter((v) => /^0\d+$/.test(v)).length;
      if (numeric >= 3 && zeros > 0) {
        const mode = [...lengths.entries()].sort((a, b) => b[1] - a[1])[0][0];
        values.forEach((v, i) => { if (/^\d+$/.test(v) && v.length < mode && !v.startsWith('0')) issues.push(issue(firstRow + i, name, 'warning', 'leading-zero-loss', `Possible leading-zero loss: most numeric SKUs have ${mode} digits and some start with 0.`, '', v)); });
      }
    }
  }
  // quantities written with a thousands separator
  for (const m of mapping.filter((x) => x.target === 'Inventory quantity')) {
    data.forEach((r, i) => {
      const v = String(r[m.index] ?? '').trim();
      if (/^\d{1,3}(?:[,. ]\d{3})+$/.test(v)) issues.push(issue(firstRow + i, headers[m.index], 'critical', 'thousands-separator', `"${v}" has a thousands separator: an importer reading it as a number will take only the part before it.`, '', v));
    });
  }
}
