import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DIST, readCatalog } from './helpers';

const read = (f: string) => {
  const lines = readFileSync(join(DIST, 'feeds', f), 'utf8').trim().split(/\r\n/);
  return { header: lines[0], rows: lines.slice(1).map((l) => l.slice(1, -1).split('","')) };
};
const pinterest = read('pinterest.csv');
const FEEDS = [
  { file: 'google.csv', cur: 'EUR', ship: 6, free: 50, countries: ['IE', 'DE', 'FR', 'CA', 'NO'], not: ['GB', 'US', 'IT', 'AU', 'KR'] },
  { file: 'google-de.csv', cur: 'EUR', ship: 6, free: 50, countries: ['DE', 'AT'], not: ['IE', 'GB', 'US', 'FR'] },
  { file: 'google-uk.csv', cur: 'GBP', ship: 5, free: 45, countries: ['GB'], not: ['IE', 'US'] },
  { file: 'google-us.csv', cur: 'USD', ship: 6, free: 55, countries: ['US'], not: ['GB', 'CA'] },
];

describe.each(FEEDS)('Google feed $file', ({ file, cur, ship, free, countries, not }) => {
  const { header, rows } = read(file);
  it('is the Pinterest feed plus the Google columns', () => {
    expect(header).toBe(`${pinterest.header},identifier_exists,shipping,age_group,gender,material`);
    expect(rows).toHaveLength(pinterest.rows.length);
  });
  it(`prices in ${cur} and says there is no barcode`, () => {
    for (const r of rows) {
      expect(r[5]).toMatch(new RegExp(`^\\d+\\.95 ${cur}$`));
      expect(r[12]).toBe('no');
    }
  });
  it('ships only to the right countries, at the right cost', () => {
    for (const r of rows) {
      const groups = r[13].split(',');
      const codes = groups.map((g) => g.split(':')[0]);
      for (const c of countries) expect(codes).toContain(c);
      for (const c of not) expect(codes).not.toContain(c);
      const price = Number(r[5].split(' ')[0]);
      for (const g of groups) {
        expect(g).toMatch(new RegExp(`^[A-Z]{2}:::\\d+\\.\\d{2} ${cur}:\\d+:\\d+:\\d+:\\d+$`));
        expect(g.split(':')[3]).toBe(`${(price >= free ? 0 : ship).toFixed(2)} ${cur}`);
      }
    }
  });
});

describe('UK and US feed prices match what the checkout charges', () => {
  const catalog = readCatalog() as Record<string, { priceCents: number; localPrices?: Record<string, Record<string, number>> }>;
  it('uses the bundle page price for products with one', () => {
    const uk = read('google-uk.csv').rows;
    const us = read('google-us.csv').rows;
    let checked = 0;
    for (const [i, r] of uk.entries()) {
      const slug = r[0].replace(/^SD-/, '').toLowerCase();
      const lp = catalog[slug]?.localPrices;
      if (!lp) continue;
      expect(Math.round(Number(r[5].split(' ')[0]) * 100)).toBe(Math.min(...Object.values(lp.GBP)));
      expect(Math.round(Number(us[i][5].split(' ')[0]) * 100)).toBe(Math.min(...Object.values(lp.USD)));
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });
});

describe('feed links open the page in the feed currency', () => {
  it.each(FEEDS)('$file', ({ file, cur }) => {
    for (const r of read(file).rows) {
      if (cur === 'EUR') expect(r[3]).not.toContain('?cur=');
      else expect(r[3]).toMatch(new RegExp(`/\\?cur=${cur}(&pack=1)?$`));
    }
  });
});

describe('Google listings never promise more than the price buys', () => {
  it('bundle pages open on the single pack', () => {
    for (const { file } of FEEDS) for (const r of read(file).rows) expect(/\/go\//.test(r[3]), r[3]).toBe(/[?&]pack=1$/.test(r[3]));
  });
  it('one animal coaster is not sold as a set, and packs say their size', () => {
    const row = (f: string, id: string) => read(f).rows.find((r) => r[0] === id)!;
    expect(row('google-uk.csv', 'SD-ANIMAL-COASTERS-CAT-PIG-AND-BEAR').slice(1, 3).join(' ')).not.toMatch(/set of|three/i);
    expect(row('google-uk.csv', 'SD-ANIMAL-COASTERS-CAT-PIG-AND-BEAR')[2]).toMatch(/^Price is for one coaster/);
    expect(row('google-de.csv', 'SD-FLOWER-MANDALA-COASTER')[1]).toContain('4er-Set');
  });
});

describe('German feed', () => {
  const { rows } = read('google-de.csv');
  it('links every product to its German page, with German words and no HTML', () => {
    for (const r of rows) {
      expect(r[3]).toContain('sunniedesigns.com/de/');
      expect(r[1], r[0]).toMatch(/[Gg]ehäkelt|Häkel|gestrickt|Strick/);
      expect(r[1].length, r[0]).toBeLessThanOrEqual(150);
      expect(r[2], r[0]).not.toMatch(/<|&amp;/);
      expect(r[2].length, r[0]).toBeGreaterThan(80);
    }
  });
});
