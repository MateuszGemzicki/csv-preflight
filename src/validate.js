// F2: validation against the Shopify product CSV rules. Every issue names the rule it breaks.
import { diagnose, issue } from './diagnose.js';
import { applyMapping } from './mapping.js';
import { ENUMS, LIMITS, MONEY, PACKED, RULE } from './shopify.js';

const num = /^-?\d+(?:\.\d+)?$/;
const blank = (v) => v == null || String(v).trim() === '';

export function validate(table) {
  const base = diagnose(table);
  const issues = [...base.issues];
  const { prepared, mapping } = base;
  if (!prepared.headers.length) return { ...base, issues, buckets: bucket(issues) };
  const records = applyMapping(prepared.data.filter((r) => r.some((c) => !blank(c))), mapping, 0).map((rec, i) => rec);
  // row numbers: recompute from the original positions of the non-empty rows
  let n = 0;
  prepared.data.forEach((r, i) => { if (r.some((c) => !blank(c))) records[n++]._row = prepared.firstRow + i; });
  const has = (c) => mapping.some((m) => m.target === c);
  const colName = (c) => prepared.headers[mapping.find((m) => m.target === c)?.index] || c;
  const add = (...a) => issues.push(issue(...a));

  const titleCol = has('Title');
  if (!titleCol) add(0, 'Title', 'critical', 'missing-title', 'There is no Title column (or none that can be matched to it).', RULE.required);
  if (!has('URL handle')) add(0, 'URL handle', 'warning', 'missing-handle', 'There is no URL handle column. New products get a handle from the title; updating existing products or adding variants needs it.', RULE.required);
  if (mapping.some((m) => m.header.toLowerCase() === 'barcode') && mapping.some((m) => m.header.toLowerCase() === 'barcodes')) add(0, 'Barcodes', 'critical', 'barcode-both', 'Both "Barcode" and "Barcodes" columns are present.', RULE.barcode);
  if (has('SKU') && !(has('Option1 name') && has('Option1 value'))) add(0, 'SKU', 'warning', 'sku-without-option', 'SKU is present but "Option1 name" / "Option1 value" are not: on update the variant option is removed.', RULE.optionName);
  if (has('Inventory tracker') && !(has('Continue selling when out of stock') && has('Fulfillment service'))) {
    if (records.some((r) => String(r['Inventory tracker'] ?? '').toLowerCase() === 'shopify')) add(0, 'Inventory tracker', 'critical', 'tracker-needs-columns', 'Inventory tracker = shopify needs the columns "Continue selling when out of stock" and "Fulfillment service".', RULE.tracker);
  }
  const packedPresent = PACKED.filter(has);
  if (packedPresent.length && packedPresent.length < PACKED.length) add(0, 'Packed product', 'critical', 'packed-columns', `Only ${packedPresent.length} of the 4 "Packed product" columns are present.`, RULE.packed);
  for (const rec of records) {
    const filled = PACKED.filter((c) => !blank(rec[c])).length;
    if (filled > 0 && filled < PACKED.length) add(rec._row, 'Packed product', 'critical', 'packed-partial', 'Some "Packed product" values are filled and others are empty.', RULE.packed);
  }

  // blank-overwrite risk: present columns with empty cells
  if (has('Title')) for (const rec of records) if (blank(rec.Title) && !blank(rec['URL handle'])) { /* variant rows may leave Title empty */ }

  for (const rec of records) {
    const row = rec._row;
    if (has('Status') && !ENUMS.Status.includes(String(rec.Status).trim().toLowerCase())) add(row, colName('Status'), 'critical', 'status', `Status "${rec.Status}" is not active, draft or archived${blank(rec.Status) ? ' (it must not be empty when the column exists)' : ''}.`, RULE.status, rec.Status);
    for (const c of ['Charge tax', 'Requires shipping']) if (has(c) && !blank(rec[c]) && !ENUMS[c].includes(String(rec[c]).trim().toLowerCase())) add(row, colName(c), 'warning', 'boolean', `"${rec[c]}" is not true/false.`, '', rec[c]);
    if (has('Inventory tracker') && !blank(rec['Inventory tracker']) && String(rec['Inventory tracker']).toLowerCase() !== 'shopify') add(row, colName('Inventory tracker'), 'warning', 'tracker', `Inventory tracker "${rec['Inventory tracker']}" is not "shopify".`, RULE.tracker, rec['Inventory tracker']);
    for (const c of MONEY) {
      const v = String(rec[c] ?? '').trim();
      if (!v || num.test(v)) continue;
      const why = /[€$£¥]|[A-Za-z]{3}\b/.test(v) ? 'contains a currency symbol or code' : /^\d+,\d{1,2}$/.test(v) ? 'uses a comma as the decimal separator' : /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(v) ? 'uses thousands separators' : 'is not a plain number';
      add(row, colName(c), 'critical', 'money-format', `"${v}" ${why}.`, RULE.money, v);
    }
    const w = String(rec['Weight value (grams)'] ?? '').trim();
    if (w && !/^\d+$/.test(w)) add(row, colName('Weight value (grams)'), 'critical', 'weight', `"${w}" is not a whole number of grams.`, RULE.weight, w);
    const q = String(rec['Inventory quantity'] ?? '').trim();
    if (q && !/^-?\d+$/.test(q) && !/^\d{1,3}(?:[,. ]\d{3})+$/.test(q)) add(row, colName('Inventory quantity'), 'critical', 'quantity', `"${q}" is not a whole number.`, '', q);
    if (String(rec['SEO title'] ?? '').length > LIMITS.seoTitle) add(row, colName('SEO title'), 'warning', 'seo-title', `SEO title has ${rec['SEO title'].length} characters (max 70).`, RULE.seoTitle, rec['SEO title']);
    if (String(rec['SEO description'] ?? '').length > LIMITS.seoDescription) add(row, colName('SEO description'), 'warning', 'seo-description', `SEO description has ${rec['SEO description'].length} characters (max 320).`, RULE.seoDescription, rec['SEO description']);
    if (String(rec['Image alt text'] ?? '').length > LIMITS.altText) add(row, colName('Image alt text'), 'warning', 'alt-text', 'Image alt text is longer than 512 characters.', '', rec['Image alt text']);
    const tags = String(rec.Tags ?? '');
    if (tags && /;|\|/.test(tags) && !tags.includes(',')) add(row, colName('Tags'), 'warning', 'tags-separator', 'Tags look separated by ; or |: Shopify expects commas in one cell.', RULE.tags, tags);
    const bc = String(rec.Barcodes ?? '');
    if (bc && bc.split(';').length > LIMITS.barcodes) add(row, colName('Barcodes'), 'critical', 'barcodes-count', 'More than 20 barcodes in one cell.', RULE.limits, bc);
    if (has('Title') && has('URL handle') && blank(rec.Title) && blank(rec['URL handle'])) add(row, colName('Title'), 'critical', 'row-without-key', 'The row has neither Title nor URL handle, so Shopify cannot tell which product it belongs to.', RULE.required);
    if (has('URL handle') && !blank(rec['URL handle']) && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(rec['URL handle']).trim())) add(row, colName('URL handle'), 'warning', 'handle-format', 'The handle has capitals, spaces or special characters; Shopify will rewrite it, which can create a new product instead of updating one.', RULE.required, rec['URL handle']);
  }

  // per product limits
  const groups = new Map();
  let current = null;
  for (const rec of records) {
    const handle = String(rec['URL handle'] ?? '').trim();
    if (handle) current = handle;
    else if (!has('URL handle')) current = String(rec.Title ?? '').trim() || current;
    if (!current) continue;
    if (!groups.has(current)) groups.set(current, []);
    groups.get(current).push(rec);
  }
  for (const [handle, rows] of groups) {
    const variants = rows.filter((r) => !blank(r.SKU) || !blank(r['Option1 value'])).length;
    if (variants > LIMITS.variants) add(rows[0]._row, 'URL handle', 'critical', 'too-many-variants', `"${handle}" has ${variants} variants (max ${LIMITS.variants}).`, RULE.limits, handle);
    else if (variants > LIMITS.variantsWarn) add(rows[0]._row, 'URL handle', 'warning', 'variants-compatibility', `"${handle}" has ${variants} variants (over ${LIMITS.variantsWarn} may not work in older themes or apps; max ${LIMITS.variants}).`, RULE.variantsCompatibility, handle);
    const images = new Set(rows.map((r) => r['Product image URL']).filter((v) => !blank(v))).size;
    if (images > LIMITS.images) add(rows[0]._row, 'Product image URL', 'critical', 'too-many-images', `"${handle}" has ${images} images (max 250).`, RULE.limits, handle);
    const optionNames = ['Option1 name', 'Option2 name', 'Option3 name'].filter((c) => rows.some((r) => !blank(r[c]))).length;
    if (prepared.headers.some((h) => /^option\s*[4-9]/i.test(h))) add(rows[0]._row, 'Option4', 'critical', 'too-many-options', 'More than 3 options (Option4 or higher).', RULE.limits, handle);
    if (optionNames > LIMITS.options) add(rows[0]._row, 'Option names', 'critical', 'too-many-options', 'More than 3 options.', RULE.limits, handle);
  }
  const info = (code, msg) => add(0, '', 'info', code, msg);
  const unmapped = mapping.filter((m) => !m.target && m.header);
  if (unmapped.length) info('unmapped-columns', `${unmapped.length} column(s) are not Shopify columns and would be ignored: ${unmapped.map((m) => m.header).slice(0, 8).join(', ')}${unmapped.length > 8 ? '…' : ''}.`);
  const low = mapping.filter((m) => m.target && m.confidence !== 'HIGH');
  if (low.length) info('guessed-columns', `${low.length} column(s) were matched by name similarity, not exact name (e.g. ${low[0].header} → ${low[0].target}). Check the mapping.`);
  return { ...base, issues, buckets: bucket(issues), records };
}

export function bucket(issues) {
  return { critical: issues.filter((i) => i.severity === 'critical'), warning: issues.filter((i) => i.severity === 'warning'), info: issues.filter((i) => i.severity === 'info') };
}
