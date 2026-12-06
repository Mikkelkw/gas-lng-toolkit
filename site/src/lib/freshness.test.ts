import { describe, expect, it } from 'vitest';
import { assumptionItems } from './assumptions';
import { anyStale, pick, sourceDates, type FreshnessInput } from './freshness';

function input(over: Partial<FreshnessInput> = {}): FreshnessInput {
  const items = {
    ...assumptionItems,
    henryHub: { ...assumptionItems.henryHub, asOf: '2026-12-01' },
    eurusd: { ...assumptionItems.eurusd, asOf: '2026-12-04' },
    ttf: { ...assumptionItems.ttf, asOf: '2026-12-02' },
    jkm: { ...assumptionItems.jkm, asOf: '2026-11-20' },
    charterRate: { ...assumptionItems.charterRate, asOf: '2026-11-18' },
  };
  return {
    storage: { asOf: '2026-12-04', days: ['2026-12-03', '2026-12-04'], lng_sendout_twh: [4.1, null] },
    weather: { updated: '2026-12-05T21:59:56+00:00' },
    status: { storage: { ok: true }, weather: { ok: true }, market: { ok: true } },
    items,
    marketLoaded: true,
    today: '2026-12-06',
    ...over,
  };
}
const state = (f: FreshnessInput, id: Parameters<typeof pick>[1][number]) => pick(sourceDates(f), [id])[0];

describe('source dates', () => {
  it('lists every source once, daily sources first', () => {
    expect(sourceDates(input()).map((r) => r.id)).toEqual(['storage', 'lng', 'weather', 'henryHub', 'eurusd', 'ttf', 'jkm', 'charterRate']);
  });

  it('daily sources inside their normal lag are current, with their own dates', () => {
    const f = input();
    expect(state(f, 'storage')).toMatchObject({ asOf: '2026-12-04', state: 'current' });
    expect(state(f, 'lng')).toMatchObject({ asOf: '2026-12-03', state: 'current' });
    expect(state(f, 'weather')).toMatchObject({ asOf: '2026-12-05', state: 'current' });
    // EIA publishes weekly: 5 days old is normal.
    expect(state(f, 'henryHub')).toMatchObject({ asOf: '2026-12-01', ageDays: 5, state: 'current' });
    expect(state(f, 'eurusd').state).toBe('current');
    expect(anyStale(sourceDates(f), ['storage', 'lng', 'weather', 'henryHub', 'eurusd'])).toBe(false);
  });

  it('a failed fetch marks the source stale even when its date looks recent', () => {
    const f = input({ status: { storage: { ok: true }, weather: { ok: true }, market: { ok: false, error: 'FetchError: 503' } } });
    expect(state(f, 'henryHub').state).toBe('stale');
    expect(state(f, 'henryHub').note).toContain('last refresh of this source failed');
    expect(state(f, 'eurusd').state).toBe('stale');
    expect(state(f, 'storage').state).toBe('current');
  });

  it('data older than the normal lag is stale even if the fetch reported success', () => {
    const f = input({ storage: { asOf: '2026-11-28', days: ['2026-11-28'], lng_sendout_twh: [4] } });
    expect(state(f, 'storage')).toMatchObject({ state: 'stale', ageDays: 8 });
    expect(state(f, 'storage').note).toContain('8 days old');
  });

  it('documented fallback values for Henry Hub and EUR/USD are never shown as current', () => {
    const f = input({ marketLoaded: false });
    expect(state(f, 'henryHub').state).toBe('stale');
    expect(state(f, 'henryHub').note).toContain('documented default');
  });

  it('missing files are stale, not current', () => {
    const f = input({ storage: null, weather: null });
    expect(state(f, 'storage')).toMatchObject({ asOf: null, state: 'stale' });
    expect(state(f, 'weather').state).toBe('stale');
  });

  it('manual inputs are always labelled snapshots, and flagged after 7 days', () => {
    const f = input();
    expect(state(f, 'ttf')).toMatchObject({ state: 'snapshot', ageDays: 4 });
    expect(state(f, 'jkm')).toMatchObject({ state: 'old-snapshot', ageDays: 16 });
    expect(state(f, 'jkm').note).toMatch(/^Snapshot, entered by hand, 16 days old\. JKM is a licensed Platts assessment/);
    expect(state(f, 'charterRate').state).toBe('old-snapshot');
    // Snapshots are labelled, not "stale".
    expect(anyStale(sourceDates(f), ['ttf', 'jkm', 'charterRate'])).toBe(false);
  });

  it('no em-dashes in any note', () => {
    for (const r of sourceDates(input({ status: { market: { ok: false } }, marketLoaded: false }))) expect(r.note).not.toContain('—');
  });
});
