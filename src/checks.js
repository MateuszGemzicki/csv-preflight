// ITS-298: two small checks for the free tool pages. Plain functions, no DOM; the files stay in the browser.
import { detectEncoding } from './csv.js';

// Typical text after UTF-8 bytes were read as Windows-1252, for example "Ã©" for "é" and "â€™" for "’".
const MOJIBAKE = /Ã[\u0080-¿]|Â[ -¿]|â€[\u0099\u009c\u009d\u0093\u0094¦]|Å[\u0082\u0084\u009bº¼]|Ä[\u0085\u0087\u0099]/g;

export function checkEncoding(bytes) {
  const info = detectEncoding(bytes);
  const text = new TextDecoder(info.encoding).decode(bytes.subarray(info.skip));
  const suspects = [...new Set(text.match(MOJIBAKE) || [])].slice(0, 10);
  let nonAscii = 0;
  for (const b of bytes) if (b > 0x7f) nonAscii++;
  return {
    encoding: info.encoding,
    bom: info.bom,
    nonAsciiBytes: nonAscii,
    replacementChars: (text.match(/�/g) || []).length,
    mojibake: info.encoding === 'utf-8' && suspects.length > 0,
    suspects,
  };
}

const SCI = /^[+-]?\d(?:[.,]\d+)?[eE][+-]?\d+$/;

// Cells that look like scientific notation, for example 1.23457E+12. `line` counts text lines (from 1).
export function findScientific(text, limit = 50) {
  const hits = [];
  let total = 0;
  const lines = String(text).split(/\r\n|\n|\r/);
  lines.forEach((line, i) => {
    for (const raw of line.split(/[,;\t|]/)) {
      const cell = raw.trim().replace(/^"|"$/g, '');
      if (!SCI.test(cell)) continue;
      total++;
      if (hits.length < limit) hits.push({ line: i + 1, value: cell });
    }
  });
  return { total, hits };
}
