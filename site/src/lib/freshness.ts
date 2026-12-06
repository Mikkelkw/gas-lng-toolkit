/**
 * "As of" date and status for every data source on the site. Pure, so the rules are testable.
 *
 * Two kinds of input:
 * - Daily: fetched by the pipeline. Stale if the last fetch failed (status.json) or the data is
 *   older than the source's normal publication lag allows.
 * - Snapshot: entered by hand because no free daily source exists (TTF, JKM, charter rate).
 *   Always labelled as a snapshot; flagged once older than SNAPSHOT_OLD_DAYS.
 */
import type { AssumptionItem, InputKey } from './assumptions';
import { STALE_AFTER_DAYS, ageInDays } from './priceAge';

export const SNAPSHOT_OLD_DAYS = STALE_AFTER_DAYS;

export type SourceState = 'current' | 'stale' | 'snapshot' | 'old-snapshot';
export type SourceId = 'storage' | 'lng' | 'weather' | 'henryHub' | 'eurusd' | 'ttf' | 'jkm' | 'charterRate';

export interface SourceDate {
  id: SourceId;
  label: string;
  provider: string;
  /** YYYY-MM-DD, or null when there is no data at all. */
  asOf: string | null;
  ageDays: number | null;
  state: SourceState;
  /** One short sentence: why this state. */
  note: string;
}

interface StatusEntry {
  ok: boolean;
  lastSuccess?: string;
  error?: string | null;
}

export interface FreshnessInput {
  storage: { asOf: string; days: string[]; lng_sendout_twh: (number | null)[] } | null;
  weather: { updated: string } | null;
  status: { storage?: StatusEntry; weather?: StatusEntry; market?: StatusEntry } | null;
  /** Netback inputs after the market overlay (Henry Hub and EUR/USD from market.json). */
  items: Record<InputKey, AssumptionItem>;
  /** True when market.json supplied Henry Hub and EUR/USD (false: documented fallback values). */
  marketLoaded: boolean;
  today: string;
}

interface DailyRule {
  id: Exclude<SourceId, 'ttf' | 'jkm' | 'charterRate'>;
  label: string;
  provider: string;
  statusKey: 'storage' | 'weather' | 'market';
  /** Oldest "as of" that is still normal for this source, in days. */
  maxAgeDays: number;
  lag: string;
}

const DAILY: DailyRule[] = [
  { id: 'storage', label: 'EU gas storage', provider: 'GIE AGSI+', statusKey: 'storage', maxAgeDays: 5, lag: 'GIE publishes each gas day the next day.' },
  { id: 'lng', label: 'LNG send-out', provider: 'GIE ALSI', statusKey: 'storage', maxAgeDays: 6, lag: 'GIE publishes each gas day the next day.' },
  { id: 'weather', label: 'Temperature forecast', provider: 'Open-Meteo', statusKey: 'weather', maxAgeDays: 2, lag: 'Fetched with each refresh.' },
  { id: 'henryHub', label: 'Henry Hub spot', provider: 'EIA', statusKey: 'market', maxAgeDays: 12, lag: 'EIA publishes the daily series once a week, so a lag of up to about 10 days is normal.' },
  { id: 'eurusd', label: 'EUR/USD', provider: 'ECB', statusKey: 'market', maxAgeDays: 5, lag: 'ECB reference rate, working days only.' },
];

const SNAPSHOTS: { id: 'ttf' | 'jkm' | 'charterRate'; label: string; provider: string; why: string }[] = [
  { id: 'ttf', label: 'TTF front-month', provider: 'Manual', why: 'TTF settlement prices are licensed (ICE Endex) and have no free daily source.' },
  { id: 'jkm', label: 'North Asia spot LNG (JKM proxy)', provider: 'Manual', why: 'JKM is a licensed Platts assessment and has no free daily source.' },
  { id: 'charterRate', label: 'LNG charter rate', provider: 'Manual', why: 'Charter rates come from weekly broker commentary, not a free daily source.' },
];

function lastNonNull(days: string[], values: (number | null)[]): string | null {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null && values[i] !== undefined) return days[i];
  return null;
}

function dailyAsOf(id: DailyRule['id'], f: FreshnessInput): string | null {
  switch (id) {
    case 'storage':
      return f.storage?.asOf ?? null;
    case 'lng':
      return f.storage ? lastNonNull(f.storage.days, f.storage.lng_sendout_twh) : null;
    case 'weather':
      return f.weather ? f.weather.updated.slice(0, 10) : null;
    case 'henryHub':
    case 'eurusd':
      return f.items[id].asOf;
  }
}

const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`);

export function sourceDates(f: FreshnessInput): SourceDate[] {
  const out: SourceDate[] = DAILY.map((r) => {
    const asOf = dailyAsOf(r.id, f);
    const ageDays = asOf ? ageInDays(asOf, f.today) : null;
    const failed = f.status?.[r.statusKey]?.ok === false;
    const fallback = r.statusKey === 'market' && !f.marketLoaded;
    let state: SourceState = 'current';
    let note = `Updated daily. ${r.lag}`;
    if (asOf === null) {
      state = 'stale';
      note = 'No data yet.';
    } else if (failed) {
      state = 'stale';
      note = 'The last refresh of this source failed. Showing the last good value.';
    } else if (fallback) {
      state = 'stale';
      note = 'Daily data not loaded. Showing the documented default.';
    } else if (ageDays !== null && ageDays > r.maxAgeDays) {
      state = 'stale';
      note = `Older than expected: ${daysText(ageDays)} old. ${r.lag}`;
    }
    return { id: r.id, label: r.label, provider: r.provider, asOf, ageDays, state, note };
  });
  for (const s of SNAPSHOTS) {
    const asOf = f.items[s.id].asOf;
    const ageDays = ageInDays(asOf, f.today);
    const old = ageDays > SNAPSHOT_OLD_DAYS;
    out.push({
      id: s.id,
      label: s.label,
      provider: s.provider,
      asOf,
      ageDays,
      state: old ? 'old-snapshot' : 'snapshot',
      note: `Snapshot, entered by hand${old ? `, ${daysText(ageDays)} old` : ''}. ${s.why} Enter your own level in the calculator.`,
    });
  }
  return out;
}

export function pick(rows: SourceDate[], ids: SourceId[]): SourceDate[] {
  return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is SourceDate => !!r);
}

/** True when any of the given daily sources is stale. Snapshots never count: they are labelled as such. */
export function anyStale(rows: SourceDate[], ids: SourceId[]): boolean {
  return pick(rows, ids).some((r) => r.state === 'stale');
}

export const STATE_LABEL: Record<SourceState, string> = {
  current: 'Daily',
  stale: 'Stale',
  snapshot: 'Snapshot',
  'old-snapshot': 'Old snapshot',
};
