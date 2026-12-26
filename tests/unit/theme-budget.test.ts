/** The price steps of /themes and /theme-finder against the prices in the data. */
import { afterAll, describe, expect, it } from 'vitest';
import { MAX_PRICES, withinPrice } from '../../src/components/themes/budget.ts';
import { finderHref, inBudget, readFinderState } from '../../src/components/themes/finder/state.ts';
import {
  apiPriceInput,
  indexHref,
  priceChoices,
  readIndexState,
} from '../../src/components/themes/params.ts';
import { get, setup } from './helpers/db.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

const everyTheme = async () => (await api.listThemes({ limit: 100 })).data.items;

describe('price steps', () => {
  it('each let more themes in than the one before, and leave some out', async () => {
    const themes = await everyTheme();
    const counts = [
      themes.filter((t) => t.price.is_free).length,
      ...MAX_PRICES.map((max) => themes.filter((t) => withinPrice(t.price.cents, max)).length),
      themes.length,
    ];
    expect(counts).toEqual([...new Set(counts)].sort((a, b) => a - b));
  });

  it('give the same themes on both pages', async () => {
    const themes = await everyTheme();
    for (const max of MAX_PRICES) {
      const listed = await api.listThemes({ ...apiPriceInput(max), limit: 100 });
      expect(listed.data.items.map((t) => t.slug)).toEqual(
        themes.filter((t) => inBudget(t, max)).map((t) => t.slug),
      );
    }
    expect((await get(http, '/api/v1/themes?max_price=free')).status).toBe(400);
  });

  it('are offered only where they lead to a theme', async () => {
    const themes = await everyTheme();
    expect(priceChoices(themes, undefined)).toEqual(['free', 'paid', ...MAX_PRICES]);
    const maestrooo = themes.filter((t) => t.vendor_info?.slug === 'maestrooo');
    expect(priceChoices(maestrooo, undefined)).not.toContain('free');
    expect(priceChoices(maestrooo, 'free')).toContain('free');
  });
});

describe('links from before the steps changed', () => {
  it('still work', async () => {
    const finder = (q: string) => readFinderState(new URLSearchParams(q), ['jewelry']);
    expect(finder('sells=jewelry&budget=350').budget).toBe('350');
    expect(finder('budget=free').budget).toBe('free');
    expect(finder('budget=99').budget).toBeUndefined();
    expect(finderHref(finder('sells=jewelry&budget=400'))).toBe(
      '/theme-finder?sells=jewelry&budget=400',
    );
    for (const price of ['under-300', '300-399', '400-plus'] as const) {
      const state = readIndexState(new URLSearchParams({ price }));
      expect(state.price).toBe(price);
      expect(indexHref(state)).toBe(`/themes?price=${price}`);
      expect((await api.listThemes(apiPriceInput(price))).data.items.length).toBeGreaterThan(0);
      expect(priceChoices(await everyTheme(), price)).toContain(price);
    }
    expect(readIndexState(new URLSearchParams({ price: 'toString' })).price).toBeUndefined();
  });
});
