// Minimal .xlsx reader that returns what is stored in the file, as text (no spreadsheet "interpretation").
// It keeps the cell types so that numbers/dates sitting where an identifier should be can be reported.
import { unzipSync, strFromU8 } from 'fflate';

const unescapeXml = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => {
  if (e === 'lt') return '<';
  if (e === 'gt') return '>';
  if (e === 'quot') return '"';
  if (e === 'apos') return "'";
  if (e === 'amp') return '&';
  return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
});

const colIndex = (ref) => {
  let n = 0;
  for (const ch of ref.replace(/[0-9]/g, '')) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
};
const attr = (s, name) => (s.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const textOf = (xml) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1])).join('');

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function dateStyles(styles) {
  if (!styles) return new Set();
  const custom = new Map();
  for (const m of styles.matchAll(/<numFmt\b[^>]*>/g)) custom.set(Number(attr(m[0], 'numFmtId')), attr(m[0], 'formatCode') || '');
  const xfs = (styles.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [''])[0];
  const out = new Set();
  [...xfs.matchAll(/<xf\b[^>]*?(?:\/>|>)/g)].forEach((m, i) => {
    const id = Number(attr(m[0], 'numFmtId') || 0);
    const code = (custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (BUILTIN_DATE.has(id) || (custom.has(id) && /[dmyhs]/i.test(code) && !/^[#0.,%\s]*$/.test(code))) out.add(i);
  });
  return out;
}

function excelDate(serial) {
  const ms = Math.round((Number(serial) - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}

export function readXlsx(bytes) {
  const files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|styles\.xml|sharedStrings\.xml|worksheets\/[^/]+\.xml|_rels\/workbook\.xml\.rels)$/.test(f.name) });
  const get = (name) => (files[name] ? strFromU8(files[name]) : '');
  const workbook = get('xl/workbook.xml');
  if (!workbook) throw new Error('This is not an Excel workbook (xl/workbook.xml is missing).');
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ name: unescapeXml(attr(m[0], 'name') || ''), rid: attr(m[0], 'r:id') }));
  const rels = new Map([...get('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map((m) => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
  const target = rels.get(sheets[0]?.rid) || 'worksheets/sheet1.xml';
  const sheetXml = get(`xl/${target.replace(/^\/?(xl\/)?/, '')}`) || get('xl/worksheets/sheet1.xml');
  if (!sheetXml) throw new Error('The workbook has no readable first sheet.');
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const dates = dateStyles(get('xl/styles.xml'));

  const rows = [];
  const cells = new Map(); // "r,c" -> { type: 'text'|'number'|'date'|'bool', raw }
  for (const rowMatch of sheetXml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attr(rowMatch[1], 'r')) - 1;
    const out = rows[r] || [];
    for (const m of (rowMatch[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(m[1], 'r');
      const c = ref ? colIndex(ref) : out.length;
      const t = attr(m[1], 't');
      const style = Number(attr(m[1], 's') || 0);
      const body = m[2] || '';
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let value = '';
      let type = 'text';
      if (t === 's') value = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') value = textOf(body);
      else if (t === 'str') value = unescapeXml(v ?? '');
      else if (t === 'b') { value = v === '1' ? 'TRUE' : 'FALSE'; type = 'bool'; }
      else if (t === 'e') value = unescapeXml(v ?? '');
      else if (v !== undefined) {
        if (dates.has(style)) { value = excelDate(v); type = 'date'; } else { value = v; type = 'number'; }
      }
      out[c] = value;
      if (type !== 'text') cells.set(`${r},${c}`, { type, raw: v });
    }
    rows[r] = out;
  }
  const dense = Array.from(rows, (r) => Array.from(r || [], (x) => x ?? ''));
  for (let i = 0; i < dense.length; i++) dense[i] ||= [];
  return { rows: dense, cells, sheet: sheets[0]?.name || 'Sheet1', sheets: sheets.map((s) => s.name) };
}
