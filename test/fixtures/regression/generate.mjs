// Builds the 20 regression fixtures byte by byte. All data is synthetic (made-up shops, products and codes; no personal data).
// Run: node test/fixtures/regression/generate.mjs   (the files are committed; run it only to change them)
import { writeFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const HEAD = ['Title', 'URL handle', 'Vendor', 'Status', 'SKU', 'Option1 name', 'Option1 value', 'Price', 'Inventory quantity'];
const ROWS = [
  ['Canvas Tote', 'canvas-tote', 'Northwind', 'active', 'TOTE-01', 'Title', 'Default Title', '19.90', '25'],
  ['Linen Shirt', 'linen-shirt', 'Northwind', 'active', 'SHIRT-S', 'Size', 'S', '49.00', '10'],
  ['Linen Shirt', 'linen-shirt', 'Northwind', 'active', 'SHIRT-M', 'Size', 'M', '49.00', '12'],
  ['Ceramic Mug', 'ceramic-mug', 'Northwind', 'draft', 'MUG-01', 'Title', 'Default Title', '12.50', '40'],
];
const join = (rows, d = ',', eol = '\n') => rows.map((r) => r.join(d)).join(eol) + eol;
const base = (d, eol) => join([HEAD, ...ROWS], d, eol);

// Windows-1250 / Windows-1252 byte tables for the letters used here.
const CP1250 = { 'ą': 0xb9, 'ć': 0xe6, 'ę': 0xea, 'ł': 0xb3, 'ń': 0xf1, 'ó': 0xf3, 'ś': 0x9c, 'ź': 0x9f, 'ż': 0xbf, 'Ł': 0xa3, 'Ś': 0x8c, 'Ż': 0xaf };
const CP1252 = { 'é': 0xe9, 'è': 0xe8, 'à': 0xe0, 'ç': 0xe7, 'ü': 0xfc, 'ö': 0xf6, 'ñ': 0xf1, 'É': 0xc9 };
const legacy = (s, table) => Buffer.from([...s].map((c) => (c.charCodeAt(0) < 128 ? c.charCodeAt(0) : table[c])));
const utf16le = (s) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, 'utf16le')]);

const files = {
  '01-utf8-comma-clean.csv': base(),
  '02-utf8-bom.csv': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(base())]),
  '03-windows1250-polish.csv': legacy(join([HEAD, ['Kubek ceramiczny łódź', 'kubek-lodz', 'Żółć', 'active', 'KUB-01', 'Title', 'Default Title', '12.50', '4'], ['Świeca zapachowa', 'swieca', 'Żółć', 'active', 'SW-01', 'Title', 'Default Title', '15.00', '9']]), CP1250),
  '04-windows1252-french.csv': legacy(join([HEAD, ['Café crème', 'cafe-creme', 'Maison Étoile', 'active', 'CAF-01', 'Title', 'Default Title', '8.90', '30'], ['Thé à la menthe', 'the-menthe', 'Maison Étoile', 'active', 'THE-01', 'Title', 'Default Title', '6.40', '22']]), CP1252),
  '05-utf16le-bom.csv': utf16le(base()),
  '06-semicolon-delimiter.csv': base(';'),
  '07-tab-delimiter.csv': base('\t'),
  '08-pipe-delimiter.csv': base('|'),
  '09-crlf-line-endings.csv': base(',', '\r\n'),
  '10-cr-only-line-endings.csv': base(',', '\r'),
  '11-mixed-line-endings.csv': [HEAD.join(','), ROWS[0].join(','), ROWS[1].join(','), ROWS[2].join(',')].reduce((a, l, i) => a + l + (i % 2 ? '\r\n' : '\n'), ''),
  '12-mojibake-utf8.csv': join([HEAD, ['CafÃ© crÃ¨me', 'cafe-creme', 'Maison Ã‰toile', 'active', 'CAF-01', 'Title', 'Default Title', '8.90', '30'], ['ThÃ© Ã  la menthe', 'the-menthe', 'Maison Ã‰toile', 'active', 'THE-01', 'Title', 'Default Title', '6.40', '22']]),
  '13-quoted-commas-newlines-quotes.csv': 'Title,URL handle,Description,Status,SKU,Price\n"Mug, large",mug-large,"Holds 400 ml, ""dishwasher safe""",active,MUG-L,12.50\n"Notebook",notebook,"Line one\nline two\nline three",active,NB-01,4.00\n"Poster ""Sunrise""",poster-sunrise,"",active,PO-01,9.00\n',
  '14-unterminated-quote.csv': 'Title,URL handle,Description,Status,SKU,Price\nMug,mug,"Holds 400 ml,active,MUG-L,12.50\nNotebook,notebook,Plain,active,NB-01,4.00\n',
  '15-empty-columns.csv': 'Title,URL handle,Status,,SKU,,Price,\nCanvas Tote,canvas-tote,active,note,TOTE-01,,19.90,\nLinen Shirt,linen-shirt,active,,SHIRT-S,,49.00,\n',
  '16-empty-rows.csv': base().replace('\nLinen Shirt,linen-shirt,Northwind,active,SHIRT-S', '\n,,,,,,,,\nLinen Shirt,linen-shirt,Northwind,active,SHIRT-S') + '\n\n,,,,,,,,\n',
  '17-preamble-lines.csv': 'Supplier price list,,,,,,,,\nExported 2026-01-01,,,,,,,,\n' + base(),
  '18-duplicate-header-extra-columns.csv': 'Title,URL handle,Status,SKU,Price,Price\nCanvas Tote,canvas-tote,active,TOTE-01,19.90,19.90\nLinen Shirt,linen-shirt,active,SHIRT-S,49.00,49.00,unexpected,more\n',
  '19-excel-damage.csv': 'Title,URL handle,SKU,Barcodes,Price,Inventory quantity\nHose 20m,hose-20m,00123,5.01234E+12,6.10,"1,200"\nHose 30m,hose-30m,1-2,5012340000012,7.20,40\nHose 40m,hose-40m,125,50123400003,8.30,15\n',
  '20-money-formats.csv': 'Title,URL handle,Status,Price,Compare-at price,Cost per item\nA,a,active,"€4,50",9.99,"1,200.00"\nB,b,active,12.50 USD,"7,99",3\nC,c,active,$19.90,25,2.5\nD,d,active,abc,,\n',
};

for (const [name, content] of Object.entries(files)) writeFileSync(new URL(name, dir), content);
console.log(`${Object.keys(files).length} files written`);
