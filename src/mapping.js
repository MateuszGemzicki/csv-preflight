// F4: deterministic column mapping (synonyms + value samples, no AI) with confidence levels and reusable templates.
import { key, lookup, UNIT_HINT, COLUMNS } from './shopify.js';

const looksLikeUrl = (v) => /^https?:\/\/\S+$/i.test(v);
const sample = (rows, c, n = 40) => rows.slice(0, n).map((r) => (r[c] ?? '').trim()).filter(Boolean);

function byContent(values) {
  if (values.length < 2) return null;
  const share = (re) => values.filter((v) => re.test(v)).length / values.length;
  if (share(/^https?:\/\/\S+\.(jpe?g|png|webp|gif|avif)(\?\S*)?$/i) > 0.7) return 'Product image URL';
  if (share(/^\d{12,14}$/) > 0.8) return 'Barcodes';
  if (share(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) > 0.9 && values.some((v) => v.includes('-'))) return null;
  return null;
}

const OPTION_HEADERS = { color: 'Option1 value', colour: 'Option1 value', size: 'Option2 value', material: 'Option3 value' };

// -> [{ index, header, target|null, confidence: 'HIGH'|'MEDIUM'|'LOW'|'NONE', unit? }]
export function suggestMapping(headers, rows = [], template = null) {
  const used = new Set();
  const result = headers.map((header, index) => {
    const k = key(header);
    const fromTemplate = template?.columns?.[header];
    if (fromTemplate !== undefined) {
      const hit = { index, header, target: fromTemplate || null, confidence: fromTemplate ? 'HIGH' : 'NONE', source: template.platform ? 'platform' : 'template' };
      if (fromTemplate && UNIT_HINT[k]) hit.unit = UNIT_HINT[k];
      return hit;
    }
    if (!k) return { index, header, target: null, confidence: 'NONE' };
    let target = lookup.high.get(k);
    let confidence = 'HIGH';
    if (!target) { target = lookup.medium.get(k); confidence = 'MEDIUM'; }
    if (!target && OPTION_HEADERS[k]) { target = OPTION_HEADERS[k]; confidence = 'LOW'; }
    if (!target) {
      target = byContent(sample(rows, index));
      confidence = 'LOW';
    }
    const entry = { index, header, target: target || null, confidence: target ? confidence : 'NONE' };
    if (UNIT_HINT[k]) entry.unit = UNIT_HINT[k];
    return entry;
  });
  // The same target twice: the better confidence keeps it, the other one is left for the user.
  const order = { HIGH: 0, MEDIUM: 1, LOW: 2, NONE: 3 };
  for (const e of [...result].sort((a, b) => order[a.confidence] - order[b.confidence] || a.index - b.index)) {
    if (!e.target) continue;
    if (used.has(e.target) && !/^Option\d/.test(e.target)) { e.duplicateOf = e.target; e.target = null; e.confidence = 'NONE'; } else used.add(e.target);
  }
  return result;
}

// rows (arrays) + mapping -> [{ _row, 'SKU': ..., ... }] with only the mapped columns
export function applyMapping(rows, mapping, firstRow = 2) {
  const picks = mapping.filter((m) => m.target);
  return rows.map((r, i) => {
    const record = { _row: firstRow + i };
    for (const m of picks) record[m.target] = (r[m.index] ?? '');
    // A column such as "Color" mapped to "Option1 value" names its own option.
    for (const m of picks) {
      const name = m.target.replace(/ value$/, ' name');
      if (name !== m.target && /^Option\d value$/.test(m.target) && !picks.some((x) => x.target === name) && key(m.header) !== key(m.target)) record[name] = m.header.trim();
    }
    return record;
  });
}

export const targets = () => COLUMNS.slice();

export function makeTemplate(name, mapping) {
  const columns = {};
  for (const m of mapping) columns[m.header] = m.target || '';
  return { version: 1, name, columns, saved: new Date().toISOString().slice(0, 10) };
}
export function parseTemplates(json) {
  try {
    const value = JSON.parse(json || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
export function templateMatches(template, headers) {
  const known = Object.keys(template.columns || {});
  if (!known.length) return 0;
  return headers.filter((h) => known.includes(h)).length / Math.max(known.length, headers.length);
}
export { looksLikeUrl };
