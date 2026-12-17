# csv-preflight

Check a Shopify product CSV (or `.xlsx`) against Shopify's import rules **before** you import it. Library, command line and GitHub Action. The file is read locally and never sent anywhere.

It finds what Excel and supplier files break: scientific notation in barcodes (`5.01234E+12`), lost leading zeros, dates in SKU columns, `1,200` stock values, bad `Status` values, price formats, too many variants or images, wrong handles, and more. Each problem names the row, the column and the Shopify rule.

> Prefer a browser? The same checks run at **[csvpreflight.its01.com](https://csvpreflight.its01.com/?utm_source=github&utm_medium=readme)**. This is our own tool. It is not affiliated with Shopify.

## Command line

```sh
npx csv-preflight products.csv
npx csv-preflight products.csv --format json
npx csv-preflight a.csv b.xlsx --fail-on warning
```

Exit code: `0` ok, `1` problems at or above `--fail-on` (`critical` by default, or `warning`, `never`), `2` usage or read error. Formats: `text`, `json`, `csv`.

Example (`examples/excel-damaged.csv`):

```
Fix first — 7 critical problems: the import would break a rule or write damaged values.
  critical row 2 [EAN] "5.01234E+12" is scientific notation: Excel turned a long number into an approximation and the digits are gone.
  critical row 2 [Stock] "1,200" has a thousands separator: ...
```

## GitHub Action

Fail a pull request when a product file would break the import:

```yaml
- uses: actions/checkout@v4
- uses: MateuszGemzicki/csv-preflight@v0
  with:
    files: data/products.csv
    fail-on: critical   # or warning, never
```

Problems show as annotations on the run.

## Library

```js
import { readFileSync } from 'node:fs';
import { checkFile } from 'csv-preflight';

const { readiness, buckets, issues } = checkFile(readFileSync('products.csv'), 'products.csv');
console.log(readiness.label);            // "Fix first" | "Review first" | "Ready to import"
for (const i of buckets.critical) console.log(i.row, i.column, i.message);
```

Each issue: `{ row, column, severity: 'critical'|'warning'|'info', code, message, rule, value }`.

## What it does not do

It does not change your file and does not talk to Shopify. Fixing, store diff and bulk repair are in the [browser tool](https://csvpreflight.its01.com/?utm_source=github&utm_medium=readme).

## Licence

MIT.
