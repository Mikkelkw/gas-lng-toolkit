/**
 * Loads the pipeline's JSON at build time, for Astro pages. One place, so every page shows the
 * same "as of" dates. Calculation stays in the pure modules this calls.
 */
import { assumptionItems } from './assumptions';
import { sourceDates, type SourceDate } from './freshness';
import { overlayMarket, type MarketFile } from './market';
import { todayUtc } from './priceAge';
import type { StatusFile, StorageFile, WeatherFile } from './storagePayload';

const files = import.meta.glob<unknown>('../../public/data/{storage,weather,status,market}.json', { eager: true, import: 'default' });
const pick = <T,>(name: string) => (Object.entries(files).find(([k]) => k.endsWith(`/${name}.json`))?.[1] ?? null) as T | null;

export const storage = pick<StorageFile>('storage');
export const weather = pick<WeatherFile>('weather');
export const status = pick<StatusFile>('status');
export const market = pick<MarketFile>('market');
export const items = overlayMarket(assumptionItems, market);
/** Build date in UTC. The site rebuilds with every data refresh. */
export const buildDay = todayUtc();

export const sources: SourceDate[] = sourceDates({
  storage,
  weather,
  status,
  items,
  marketLoaded: !!market && items.henryHub.asOf === market.henryHub?.asOf && items.eurusd.asOf === market.eurusd?.asOf,
  today: buildDay,
});
