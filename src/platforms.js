// Built-in column presets for the export files of other shop platforms (paid mapping). Deterministic, no AI.
// A preset maps header keys (see key() in shopify.js) to a Shopify column; null means "not exported" and the note says why.
// The header names are the platforms' own export headers; the presets are checked only against the sample headers in tests.
import { key } from './shopify.js';

export const PLATFORMS = [
  {
    id: 'woocommerce', name: 'WooCommerce',
    signature: ['sku', 'name', 'regularprice', 'saleprice', 'shortdescription'], needs: 3,
    columns: {
      sku: 'SKU', name: 'Title', description: 'Description', regularprice: 'Price', tags: 'Tags', categories: 'Type',
      weightkg: 'Weight value (grams)', stock: 'Inventory quantity',
      id: null, type: null, published: null, shortdescription: null, saleprice: null, images: null,
    },
    notes: [
      'Regular price becomes Price. Sale price is not exported: map it yourself if you want it as Price.',
      'Type (simple, variable) and Published (1 / 0) are WooCommerce values that Shopify does not accept, so they are not exported.',
      'Images are listed in one cell, separated by commas. Split them into separate rows before you import.',
    ],
  },
  {
    id: 'bigcommerce', name: 'BigCommerce',
    signature: ['itemtype', 'productname', 'producttype', 'code', 'brandname'], needs: 3,
    columns: {
      productname: 'Title', code: 'SKU', price: 'Price', costprice: 'Cost per item', productdescription: 'Description',
      brandname: 'Vendor', productimageurl1: 'Product image URL', currentstocklevel: 'Inventory quantity', weight: 'Weight value (grams)',
      itemtype: null, producttype: null, saleprice: null,
    },
    notes: [
      'Sale Price is not exported. Weight is in the unit of your BigCommerce store: choose it on the Prices tab.',
      'Only the first image column is mapped. Other image columns can be mapped by hand.',
    ],
  },
  {
    id: 'wix', name: 'Wix',
    signature: ['handleid', 'fieldtype', 'productimageurl', 'ribbon', 'surcharge'], needs: 3,
    columns: {
      handleid: 'URL handle', name: 'Title', description: 'Description', productimageurl: 'Product image URL', collection: 'Collection',
      sku: 'SKU', price: 'Price', visible: 'Published on online store', weight: 'Weight value (grams)', cost: 'Cost per item',
      fieldtype: null, ribbon: null, surcharge: null, inventory: null,
    },
    notes: [
      'Inventory in a Wix file can be text (InStock) instead of a number, so it is not exported.',
      'Weight is in the unit of your Wix store: choose it on the Prices tab.',
    ],
  },
  {
    id: 'squarespace', name: 'Squarespace',
    signature: ['productidnoneditable', 'producturl', 'hostedimageurls', 'onsale', 'optionname1'], needs: 3,
    columns: {
      producturl: 'URL handle', title: 'Title', description: 'Description', sku: 'SKU', optionname1: 'Option1 name', optionvalue1: 'Option1 value',
      optionname2: 'Option2 name', optionvalue2: 'Option2 value', optionname3: 'Option3 name', optionvalue3: 'Option3 value',
      price: 'Price', stock: 'Inventory quantity', categories: 'Collection', tags: 'Tags', weight: 'Weight value (grams)', visible: 'Published on online store',
      productidnoneditable: null, variantidnoneditable: null, producttypenoneditable: null, productpage: null, saleprice: null, onsale: null, hostedimageurls: null,
    },
    notes: [
      'Sale Price is not exported. Weight is in the unit of your Squarespace store: choose it on the Prices tab.',
      'Hosted Image URLs are listed in one cell. Split them into separate rows before you import.',
    ],
  },
];

// -> the platform whose signature headers appear in the file, or null (needs `needs` signature headers; the best match wins)
export function detectPlatform(headers) {
  const keys = new Set(headers.map(key));
  let best = null; let bestHits = 0;
  for (const p of PLATFORMS) {
    const hits = p.signature.filter((k) => keys.has(k)).length;
    if (hits >= p.needs && hits > bestHits) { best = p; bestHits = hits; }
  }
  return best;
}

// -> a template as makeTemplate() builds it, keyed by the file's own headers; headers the preset does not know are left to the normal matching
export function platformTemplate(platform, headers) {
  const columns = {};
  for (const header of headers) {
    const k = key(header);
    if (Object.hasOwn(platform.columns, k)) columns[header] = platform.columns[k] || '';
  }
  return { version: 1, name: platform.name, platform: platform.id, notes: platform.notes, columns };
}
