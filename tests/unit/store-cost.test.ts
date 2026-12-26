import { describe, expect, it } from 'vitest';
import { setupCost } from '../../src/components/stores/cost.ts';

const app = (from_cents: number | null, free_plan: boolean | null = false) =>
  ({ pricing: { from_cents, free_plan } }) as Parameters<typeof setupCost>[1][number];
const theme = (cents: number | null, note = 'Price not listed') => ({
  name: 'Prestige theme',
  cents,
  note,
});

describe('what the same setup costs', () => {
  it('adds up what has a price', () => {
    const cost = setupCost(theme(40000), [app(2000), app(2900), app(900, true)], 3);
    expect(cost.total).toBe('$400 once, then from $49 a month');
    expect(cost.short).toBe('Same setup: $400 once, then from $49 a month');
    expect(cost.title).toBe('What it costs to start with the same setup');
    expect(cost.partial).toBe(false);
  });

  it('never calls something free when we do not know its price', () => {
    const cost = setupCost(theme(null, 'Not known'), [app(null, true), app(null, true)], 3);
    expect(cost.total).toBe('2 of 3 apps are free to install');
    expect(cost.short).toBe('Same apps: 2 of 3 free to install');
    expect(cost.title).toBe('What it costs to start with the same apps');
    expect(cost.partial).toBe(true);
    expect(cost.rows).toEqual([
      { label: 'Prestige theme', value: 'Not known' },
      { label: '2 apps', value: 'Free to install' },
      { label: '1 app', value: 'Price not listed' },
    ]);
  });

  it('says how many prices are missing from the total', () => {
    const cost = setupCost(theme(0), [app(3000), app(null)], 4);
    expect(cost.total).toBe('Free theme, then from $30 a month');
    expect(cost.short).toBe('Same setup: free theme, then from $30 a month, 3 prices not listed');
    expect(cost.partial).toBe(true);
  });

  it('says so when everything is free', () => {
    expect(setupCost(theme(0), [app(null, true), app(500, true)], 2).total).toBe(
      'Free theme, all 2 apps are free to install',
    );
  });
});
