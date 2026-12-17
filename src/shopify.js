// Shopify product CSV rules (source: help.shopify.com/en/manual/products/import-export/using-csv, read 2026-11-13).

export const COLUMNS = ['Title', 'URL handle', 'Description', 'Vendor', 'Product category', 'Type', 'Tags', 'Collection',
  'Published on online store', 'Status', 'SKU', 'Barcodes', 'Option1 name', 'Option1 value', 'Option1 LinkedTo',
  'Option2 name', 'Option2 value', 'Option2 LinkedTo', 'Option3 name', 'Option3 value', 'Option3 LinkedTo',
  'Price', 'Price / International', 'Compare-at price', 'Compare-at price / International', 'Cost per item',
  'Charge tax', 'Inventory tracker', 'Inventory quantity', 'Continue selling when out of stock',
  'Weight value (grams)', 'Weight unit for display', 'Packed product length', 'Packed product width',
  'Packed product height', 'Packed product dimension unit', 'Requires shipping', 'Fulfillment service',
  'Included / [Primary]', 'Included / International', 'Product image URL', 'Image position', 'Image alt text',
  'Variant image URL', 'Gift card', 'SEO title', 'SEO description', 'Google Shopping / Google Product Category'];

export const IDENTIFIERS = ['SKU', 'Barcodes', 'URL handle'];
export const MONEY = ['Price', 'Price / International', 'Compare-at price', 'Compare-at price / International', 'Cost per item'];
export const PACKED = ['Packed product length', 'Packed product width', 'Packed product height', 'Packed product dimension unit'];

export const LIMITS = { fileBytes: 15 * 1024 * 1024, options: 3, variants: 2048, variantsWarn: 100, images: 250, tags: 250, seoTitle: 70, seoDescription: 320, altText: 512, barcodes: 20 };
export const ENUMS = {
  Status: ['active', 'draft', 'archived'],
  'Inventory tracker': ['shopify', ''],
  'Charge tax': ['true', 'false', 'yes', 'no'],
  'Requires shipping': ['true', 'false', 'yes', 'no'],
  'Continue selling when out of stock': ['true', 'false', 'yes', 'no', 'deny', 'continue'],
};

export const RULE = {
  required: 'Updating products requires the "URL handle" and "Title" columns; new products require "Title" (and "URL handle" when adding variants).',
  blankOverwrites: 'A column that is present but empty overwrites the store value with an empty one; a column that is absent leaves the value untouched.',
  optionName: 'If the SKU column is present but "Option1 name" and "Option1 value" are missing, the variant option is removed.',
  status: 'If the Status column is present it must have a value: active, draft or archived (absent: active).',
  tracker: 'Inventory tracker = shopify requires "Continue selling when out of stock" and "Fulfillment service".',
  packed: 'Fill all four "Packed product" columns or none; a mix causes an import error.',
  barcode: 'The "Barcode" and "Barcodes" columns cannot appear together; the file will not import.',
  money: 'Price, Compare-at price and Cost per item must be numbers without a currency symbol, with a dot as the decimal separator (9.99).',
  weight: 'Weight value (grams) is a whole number of grams without a unit (5.125 kg is 5125).',
  limits: 'Limits: 15 MB per file, 3 options, 2048 variants, 250 images and 250 tags per product.',
  variantsCompatibility: 'Shopify allows up to 2048 variants per product, but more than 100 variants may not work with older themes or apps.',
  seoTitle: 'SEO title: at most 70 characters.',
  seoDescription: 'SEO description: at most 320 characters.',
  encoding: 'The file must be UTF-8 with LF line endings.',
  tags: 'Tags are separated by commas in one cell; at most 250 per product.',
};

// header -> lookup key: lowercase letters/digits only
export const key = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// canonical column -> [HIGH-confidence keys (Shopify's own names, old and new), MEDIUM-confidence supplier synonyms]
const SYN = {
  'Title': [['title', 'producttitle'], ['name', 'productname', 'itemname', 'productdescription', 'itemdescription', 'articlename']],
  'URL handle': [['urlhandle', 'handle'], ['slug', 'urlkey', 'permalink']],
  'Description': [['description', 'bodyhtml', 'body'], ['longdescription', 'productdetails', 'details', 'fulldescription']],
  'Vendor': [['vendor'], ['brand', 'manufacturer', 'supplier', 'brandname']],
  'Product category': [['productcategory', 'googleproductcategory'], ['producttaxonomy']],
  'Type': [['type', 'producttype'], ['itemtype', 'producttypes']],
  'Tags': [['tags'], ['tag', 'keywords', 'labels']],
  'Collection': [['collection'], ['collections', 'category', 'categories']],
  'Published on online store': [['publishedononlinestore', 'published'], ['visible', 'online']],
  'Status': [['status'], ['productstatus']],
  'SKU': [['sku', 'variantsku'], ['suppliersku', 'partnumber', 'partno', 'itemcode', 'itemnumber', 'itemno', 'articlenumber', 'articleno', 'productcode', 'reference', 'ref', 'mpn', 'modelnumber', 'stockcode', 'code']],
  'Barcodes': [['barcodes', 'barcode', 'variantbarcode'], ['ean', 'ean13', 'upc', 'gtin', 'gtin13', 'isbn']],
  'Option1 name': [['option1name'], []], 'Option1 value': [['option1value'], ['option1']],
  'Option2 name': [['option2name'], []], 'Option2 value': [['option2value'], ['option2']],
  'Option3 name': [['option3name'], []], 'Option3 value': [['option3value'], ['option3']],
  'Option1 LinkedTo': [['option1linkedto'], []], 'Option2 LinkedTo': [['option2linkedto'], []], 'Option3 LinkedTo': [['option3linkedto'], []],
  'Price': [['price', 'variantprice'], ['retailprice', 'rrp', 'msrp', 'sellingprice', 'saleprice', 'unitprice', 'retail', 'pvp', 'priceincvat', 'pricegross']],
  'Price / International': [['priceinternational'], []],
  'Compare-at price': [['compareatprice', 'variantcompareatprice'], ['comparepriceat', 'listprice', 'wasprice', 'originalprice', 'regularprice']],
  'Compare-at price / International': [['compareatpriceinternational'], []],
  'Cost per item': [['costperitem'], ['cost', 'wholesaleprice', 'wholesale', 'costprice', 'buyprice', 'purchaseprice', 'dealerprice', 'tradeprice']],
  'Charge tax': [['chargetax', 'varianttaxable'], ['taxable']],
  'Inventory tracker': [['inventorytracker', 'varianttracker', 'varianttracker'], []],
  'Inventory quantity': [['inventoryquantity', 'varianthinventoryqty', 'variantinventoryqty'], ['inventoryqty', 'qty', 'quantity', 'stock', 'onhand', 'stocklevel', 'available', 'instock', 'stockqty']],
  'Continue selling when out of stock': [['continuesellingwhenoutofstock', 'variantinventorypolicy'], ['backorder']],
  'Weight value (grams)': [['weightvaluegrams', 'variantgrams'], ['weight', 'grams', 'weightg', 'weightkg', 'weightlb', 'weightlbs', 'weightoz', 'itemweight', 'gramweight']],
  'Weight unit for display': [['weightunitfordisplay', 'variantweightunit'], []],
  'Packed product length': [['packedproductlength'], []], 'Packed product width': [['packedproductwidth'], []],
  'Packed product height': [['packedproductheight'], []], 'Packed product dimension unit': [['packedproductdimensionunit'], []],
  'Requires shipping': [['requiresshipping', 'variantrequiresshipping'], []],
  'Fulfillment service': [['fulfillmentservice', 'variantfulfillmentservice'], []],
  'Included / [Primary]': [['includedprimary'], []], 'Included / International': [['includedinternational'], []],
  'Product image URL': [['productimageurl', 'imagesrc'], ['image', 'imageurl', 'images', 'picture', 'photo', 'imagelink', 'mainimage', 'pictureurl', 'photourl']],
  'Image position': [['imageposition'], []],
  'Image alt text': [['imagealttext'], ['alt', 'imagealt', 'alttext']],
  'Variant image URL': [['variantimageurl', 'variantimage'], []],
  'Gift card': [['giftcard'], []],
  'SEO title': [['seotitle'], ['metatitle', 'pagetitle']],
  'SEO description': [['seodescription'], ['metadescription']],
  'Google Shopping / Google Product Category': [['googleshoppinggoogleproductcategory'], []],
};
export const SYNONYMS = SYN;

export const lookup = (() => {
  const high = new Map();
  const medium = new Map();
  for (const [canonical, [h, m]] of Object.entries(SYN)) {
    for (const k of [key(canonical), ...h]) high.set(k, canonical);
    for (const k of m) if (!high.has(k)) medium.set(k, canonical);
  }
  return { high, medium };
})();

export const UNIT_HINT = { weightkg: 'kg', weightlb: 'lb', weightlbs: 'lb', weightoz: 'oz' };
