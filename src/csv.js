// Reading a file as bytes (never through a spreadsheet's interpretation): encoding, delimiter, line endings, CSV parsing.

const MOJIBAKE = /Ã[\u0080-¿]|Â[ -¿]|â€[\u0099\u009c\u009d\u0093\u0094¦]|Å[\u0082\u0084\u009bº¼]|Ä[\u0085\u0087\u0099]/;

export function detectEncoding(bytes) {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { encoding: 'utf-8', bom: true, skip: 3 };
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return { encoding: 'utf-16le', bom: true, skip: 2 };
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return { encoding: 'utf-16be', bom: true, skip: 2 };
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return { encoding: 'utf-8', bom: false, skip: 0 };
  } catch { /* not UTF-8 */ }
  // Single-byte legacy: bytes that are Polish/Central European letters in Windows-1250 (ą ć ę ł ń ś ź ż and capitals).
  const central = new Set([0x9c, 0x9f, 0xb9, 0xb3, 0xbf, 0xa5, 0xa3, 0xaf, 0x8c, 0x8f]);
  let hits = 0;
  for (const byte of b) if (central.has(byte)) hits++;
  return { encoding: hits > 0 ? 'windows-1250' : 'windows-1252', bom: false, skip: 0 };
}

export function decode(bytes) {
  const info = detectEncoding(bytes);
  const text = new TextDecoder(info.encoding).decode(bytes.subarray(info.skip));
  return { ...info, text, mojibake: info.encoding === 'utf-8' && MOJIBAKE.test(text), replacement: text.includes('�') };
}

export function lineEndings(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  const cr = (text.match(/\r(?!\n)/g) || []).length;
  const kinds = [crlf && 'CRLF', lf && 'LF', cr && 'CR'].filter(Boolean);
  return kinds.length > 1 ? 'mixed' : kinds[0] || 'none';
}

export function detectDelimiter(text) {
  const sample = text.slice(0, 20000);
  let best = { delimiter: ',', score: -1 };
  for (const delimiter of [',', ';', '\t', '|']) {
    const rows = parseCsv(sample, delimiter).filter((r) => r.length > 1 || (r[0] ?? '') !== '').slice(0, 15);
    if (!rows.length) continue;
    const widths = rows.map((r) => r.length);
    const common = widths.sort((a, c) => widths.filter((x) => x === c).length - widths.filter((x) => x === a).length)[0];
    const consistent = widths.filter((w) => w === common).length / widths.length;
    const score = common > 1 ? consistent * 100 + Math.min(common, 20) : 0;
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

// RFC 4180 parser. Returns rows of strings; `unterminated` is true when a quote was never closed.
export function parseCsv(text, delimiter = ',') {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"' && field === '') { quoted = true; i++; continue; }
    if (c === delimiter) { row.push(field); field = ''; i++; continue; }
    if (c === '\r' || c === '\n') {
      row.push(field); field = ''; rows.push(row); row = [];
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++; continue;
    }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  rows.unterminated = quoted;
  return rows;
}

export function serializeCsv(rows, delimiter = ',') {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) || s.includes(delimiter) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(delimiter)).join('\n') + '\n';
}

// bytes -> { rows, meta }. Handles .xlsx (via the injected reader) and delimited text.
export function readTable(bytes, name = '', readXlsx = null) {
  const isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  if (isZip || /\.xlsx$/i.test(name)) {
    if (!isZip) return { rows: [], meta: { kind: 'unknown', error: 'The file is named .xlsx but is not a ZIP-based workbook.' } };
    if (!readXlsx) throw new Error('xlsx reader missing');
    const { rows, cells, sheet, sheets } = readXlsx(bytes);
    return { rows, meta: { kind: 'xlsx', encoding: 'n/a', delimiter: 'n/a', lineEndings: 'n/a', cells, sheet, sheets } };
  }
  if (/\.xls$/i.test(name) || (bytes.length > 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11)) {
    return { rows: [], meta: { kind: 'unknown', error: 'Legacy .xls is not supported. Save the sheet as .xlsx or .csv (UTF-8).' } };
  }
  const dec = decode(bytes);
  const delimiter = detectDelimiter(dec.text);
  const rows = parseCsv(dec.text, delimiter);
  return {
    rows,
    meta: { kind: 'csv', encoding: dec.encoding, bom: dec.bom, mojibake: dec.mojibake, replacement: dec.replacement,
      delimiter, lineEndings: lineEndings(dec.text), unterminated: rows.unterminated, bytes: bytes.length },
  };
}
