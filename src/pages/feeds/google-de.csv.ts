import type { APIRoute } from 'astro';
import { productFeedCsv } from '../../lib/product-feed';
import { shippingFeedValue } from '../../lib/seo';

export const prerender = true;

/** Google Merchant Center feed in German (feed label DE) for Germany and Austria: German titles and
 * descriptions, links to the German pages, euro prices. */
export const GET: APIRoute = () =>
  productFeedCsv(['identifier_exists', 'shipping'], (cents) => ['no', shippingFeedValue(cents, 'EUR', ['DE', 'AT'])], 'EUR', { lang: 'de' });
