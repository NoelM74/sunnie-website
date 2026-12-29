import { getCollection } from 'astro:content';
import { getImage } from 'astro:assets';
import { site } from '../data/site';
import { packFor, productHref } from './lander-products';
import { toLocalCents, type Currency } from './currency';
import { CATEGORY_LABELS, GROUP_LABELS } from './products';
import { absoluteUrl, firstSentences } from './seo';
import { LANDERS_DE } from '../i18n/de/landers';
import { PRODUCTS_DE } from '../i18n/de/products';
import { germanHref } from '../i18n/de/catalog';

/** What the feed's (lowest) price buys, for products sold in several sizes or packs. A listing must never
 * suggest more than its price buys, so this opens the Google description. `title` is the German title. */
const PRICE_BUYS: Record<string, { en: string; de: string; title?: string }> = {
  'animal-coasters-cat-pig-and-bear': { en: 'Price is for one coaster: cat, pig or bear.', de: 'Der Preis gilt für einen Untersetzer: Katze, Schwein oder Bär.', title: 'Gehäkelter Tier-Untersetzer mit Fruchtbauch: Katze, Schwein oder Bär' },
  'flower-mandala-coaster': { en: 'Price is for the pack of 4 coasters with one mini basket.', de: 'Der Preis gilt für die 4er-Packung mit einem Mini-Körbchen.', title: 'Gehäkelte Blumen-Mandala-Untersetzer mit Mini-Körbchen, 4er-Set' },
  'carnation-mug-rug-that-folds-into-a-mini': { en: 'Price is for a set of 2.', de: 'Der Preis gilt für ein 2er-Set.', title: 'Gehäkelte Nelken-Untersetzer, die sich zum Strauß falten, 2er-Set' },
  'rose-flower-coaster-with-mini-basket': { en: 'Price is for a set of 2, each with its own basket.', de: 'Der Preis gilt für ein 2er-Set, jeder mit eigenem Körbchen.', title: 'Gehäkelte Rosen-Untersetzer mit Mini-Körbchen, 2er-Set' },
  'panda-crossbody-bag': { en: 'Price is for the mini tote.', de: 'Der Preis gilt für die Mini-Tote.' },
  'fat-lips-girl-crossbody-phone-bag-with-daisy': { en: 'Price is for the small bag, 20 cm.', de: 'Der Preis gilt für die kleine Tasche, 20 cm.' },
  'flower-shoulder-bag-with-flower-charm': { en: 'Price is for the small size.', de: 'Der Preis gilt für die kleine Größe.' },
  'rainbow-crochet-wizard-hat': { en: 'Price is for the size for 2 to 5 years.', de: 'Der Preis gilt für die Größe 2 bis 5 Jahre.' },
};
export const PRICE_BUYS_IDS = Object.keys(PRICE_BUYS);
const AGE_GROUP: Record<string, string> = { 'giraffe-crossbody-bag-for-kids': 'kids', 'rainbow-crochet-wizard-hat': 'toddler' };
/** Extra Google columns: who it's for (bags and hats only), and what it's made of. */
export const GOOGLE_HEADERS = ['age_group', 'gender', 'material'];

const stripTags = (html: string) => html.replace(/<\/(p|li)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
/** German title and description: from the German product page, or the German bundle page. */
function german(id: string): { title: string; text: string } {
  const p = PRODUCTS_DE[id];
  if (p) return { title: p.seoTitle, text: firstSentences(stripTags(p.body), 4) };
  const l = LANDERS_DE[packFor(id)!.lander.slug];
  // Bundle titles carry the range or shop name after a bar: keep the part that says what it is.
  const title = PRICE_BUYS[id]?.title ?? l.title.split(' | ').sort((a, b) => b.length - a.length)[0];
  return { title, text: `${l.description} ${l.hero.sub}` };
}

/** Google product taxonomy paths, which Pinterest also uses. */
const GOOGLE_CATEGORY: Record<string, string> = {
  bags: 'Apparel & Accessories > Handbags, Wallets & Cases > Handbags',
  hats: 'Apparel & Accessories > Clothing Accessories > Hats',
  coasters: 'Home & Garden > Kitchen & Dining > Barware > Coasters',
};

export const BASE_HEADERS = [
  'id', 'title', 'description', 'link', 'image_link', 'price', 'availability',
  'condition', 'brand', 'google_product_category', 'product_type', 'additional_image_link',
];

/** A product's lowest price in `currency`, as its page and the checkout charge it: a bundle page's
 * own single-pack price list, else the euro price converted (rounded up to .95). */
export function fromCents(slug: string, priceEur: number, currency: Currency): number {
  const pack = packFor(slug);
  if (pack && !pack.lander.sizes) return currency === 'GBP' ? pack.price.gbp : currency === 'USD' ? pack.price.usd : pack.price.eur;
  return toLocalCents(Math.round(priceEur * 100), currency);
}

const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/** One row per product at its lowest ("From") price, shared by the Pinterest and Google feeds.
 * No review columns: Etsy reviews are shop-level, not per product. `extra` adds columns. */
export async function productFeedCsv(
  extraHeaders: string[] = [],
  extra: (priceCents: number) => string[] = () => [],
  currency: Currency = 'EUR',
  /** Set for Google feeds: adds GOOGLE_HEADERS, says what the price buys, and opens bundle pages on one piece. */
  google?: { lang: 'en' | 'de' },
): Promise<Response> {
  const products = (await getCollection('products')).sort((a, b) => a.id.localeCompare(b.id));
  const rows = await Promise.all(
    products.map(async (p) => {
      const photo = async (src: ImageMetadata) => absoluteUrl((await getImage({ src, width: 1000, format: 'jpg' })).src);
      const [main, ...more] = p.data.images;
      const extras = await Promise.all(more.slice(0, 10).map((i) => photo(i.src)));
      const type = p.data.group ? `${CATEGORY_LABELS[p.data.category]} > ${GROUP_LABELS[p.data.group]}` : CATEGORY_LABELS[p.data.category];
      const de = google?.lang === 'de' ? german(p.id) : null;
      const buys = google ? PRICE_BUYS[p.id]?.[google.lang] : undefined;
      const text = de?.text ?? firstSentences(p.body ?? '', 4);
      // UK and US feeds: the page opens in pounds or dollars. Bundle pages open on the single pack,
      // so the price Google shows is the one already selected.
      const query = [currency !== 'EUR' && `cur=${currency}`, google && packFor(p.id) && 'pack=1'].filter(Boolean).join('&');
      const wear = p.data.category !== 'coasters';
      const materials = (de ? PRODUCTS_DE[p.id]?.materials ?? [] : p.data.materials).slice(0, 3).join('/');
      return [
        `SD-${p.id.toUpperCase()}`,
        de?.title ?? p.data.seoTitle ?? p.data.name,
        buys ? `${buys} ${text}` : text,
        absoluteUrl(de ? germanHref(p.id)! : productHref(p.id)) + (query && `?${query}`),
        await photo(main.src),
        `${(fromCents(p.id, p.data.price, currency) / 100).toFixed(2)} ${currency}`,
        p.data.inStock ? 'in stock' : 'out of stock',
        'new',
        site.name,
        GOOGLE_CATEGORY[p.data.category] ?? '',
        type,
        extras.join(','),
        ...extra(fromCents(p.id, p.data.price, currency)),
        ...(google ? [wear ? AGE_GROUP[p.id] ?? 'adult' : '', wear ? 'unisex' : '', materials] : []),
      ].map(cell).join(',');
    }),
  );
  const csv = [[...BASE_HEADERS, ...extraHeaders, ...(google ? GOOGLE_HEADERS : [])].join(','), ...rows].join('\r\n') + '\r\n';
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8' } });
}
