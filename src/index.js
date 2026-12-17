// Public API of csv-preflight. Everything runs locally; no network calls.
import { readTable } from './csv.js';
import { readXlsx } from './xlsx.js';
import { validate, bucket } from './validate.js';
import { readiness, reportCsv } from './report.js';

export { validate, bucket, readiness, reportCsv, readTable, readXlsx };
export { checkEncoding, findScientific } from './checks.js';
export { detectPlatform } from './platforms.js';

/**
 * Check a Shopify product CSV (or .xlsx) against Shopify's import rules.
 * @param {Uint8Array|Buffer} bytes file content
 * @param {string} [name] file name (used to detect .xlsx)
 * @returns {{summary, issues, buckets, readiness}}
 */
export function checkFile(bytes, name = '') {
  const table = readTable(new Uint8Array(bytes), name, readXlsx);
  const result = validate(table);
  return { summary: result.summary, issues: result.issues, buckets: result.buckets, readiness: readiness(result.issues) };
}
