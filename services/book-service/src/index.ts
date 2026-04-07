import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { createLogger } from '@polymarket-scanner/logger';
import {
  PolymarketMarketSocket,
  PolymarketRestClient,
  type MarketSocketEvent,
} from '@polymarket-scanner/polymarket-client';
import type { BookSignalMetrics, BookState, OrderBookSummary, PriceLevel } from '@polymarket-scanner/types';
import { chunkArray, msSince } from '@polymarket-scanner/utils';

const HISTORY_LIMIT = 32;
const HYDRATE_BOOK_CHUNK_SIZE = 25;
const FEE_RATE_CHUNK_SIZE = 10;
const MAX_FEE_RATE_LOOKUPS_PER_HYDRATION = 40;
const FEE_RATE_FAILURE_COOLDOWN_MS = 5 * 60 * 1000;
const FEE_RATE_ENDPOINT_FAILURE_STREAK_THRESHOLD = 3;
const FEE_RATE_ENDPOINT_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_BOOK_LEVELS = 64;

type BookHistoryPoint = {
  observedAtMs: number;
  bestBid: number | null;
  bestAsk: number | null;
};

function parseTimestampMs(timestamp: string): number {
  const numericTimestamp = Number(timestamp);

  if (Number.isFinite(numericTimestamp) && numericTimestamp > 0) {
    return numericTimestamp;
  }

  return Date.parse(timestamp);
}

function sortBids(levels: PriceLevel[]): PriceLevel[] {
  return [...levels].sort((left, right) => Number(right.price) - Number(left.price)).slice(0, MAX_BOOK_LEVELS);
}

function sortAsks(levels: PriceLevel[]): PriceLevel[] {
  return [...levels].sort((left, right) => Number(left.price) - Number(right.price)).slice(0, MAX_BOOK_LEVELS);
}

function upsertLevel(levels: PriceLevel[], nextLevel: PriceLevel, side: 'BUY' | 'SELL'): PriceLevel[] {
  const filtered = levels.filter((level) => level.price !== nextLevel.price);

  if (Number(nextLevel.size) > 0) {
    filtered.push(nextLevel);
  }

  return side === 'BUY' ? sortBids(filtered) : sortAsks(filtered);
}

function toBookState(summary: OrderBookSummary, feeRateBps?: number | null): BookState {
  const updatedAtMs = parseTimestampMs(summary.timestamp);

  return {
    ...summary,
    bids: summary.bids.slice(0, MAX_BOOK_LEVELS),
    asks: summary.asks.slice(0, MAX_BOOK_LEVELS),
    feeRateBps: feeRateBps ?? null,
    updatedAtMs,
    dataAgeMs: msSince(updatedAtMs),
    tradable: summary.asks.length > 0,
  };
}

function numericPrice(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function computeSpreadBps(bestBid: number | null, bestAsk: number | null): number {
  if (!bestBid || !bestAsk || bestBid <= 0 || bestAsk <= 0) {
    return 0;
  }

  const mid = (bestBid + bestAsk) / 2;
  return mid > 0 ? ((bestAsk - bestBid) / mid) * 10_000 : 0;
}

function computeVolatilityBps(series: Array<number | null>): number {
  const values = series.filter((value): value is number => Number.isFinite(value));

  if (values.length < 2) {
    return 0;
  }

  const moves: number[] = [];
  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1]!;
    const current = values[index]!;

    if (previous <= 0 || current <= 0) {
      continue;
    }

    moves.push((Math.abs(current - previous) / previous) * 10_000);
  }

  if (moves.length === 0) {
    return 0;
  }

  return moves.reduce((sum, value) => sum + value, 0) / moves.length;
}

export class BookService {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'book-service' });

  private readonly restClient: PolymarketRestClient;

  private readonly marketSocket?: PolymarketMarketSocket;

  private readonly feeRateByToken = new Map<string, number>();

  private readonly feeRateFailureAtByToken = new Map<string, number>();

  private feeRateEndpointCooldownUntil = 0;

  private feeRateFailureStreak = 0;

  private readonly bookByToken = new Map<string, BookState>();

  private readonly historyByToken = new Map<string, BookHistoryPoint[]>();

  private subscribedAssetFingerprint = '';

  private wsConnected = false;

  public constructor(config = getConfig(), restClient = new PolymarketRestClient(config)) {
    this.config = config;
    this.restClient = restClient;

    if (config.polymarket.wsEnabled) {
      this.marketSocket = new PolymarketMarketSocket(config);
      this.marketSocket.on('connected', () => {
        this.wsConnected = true;
      });
      this.marketSocket.on('disconnected', () => {
        this.wsConnected = false;
      });
      this.marketSocket.on('event', (event: MarketSocketEvent) => {
        this.applySocketEvent(event);
      });
    }
  }

  public async hydrateBooks(tokenIds: string[]): Promise<BookState[]> {
    const uniqueTokenIds = [...new Set(tokenIds)];
    const hydratedBooks: BookState[] = [];

    for (const chunk of chunkArray(uniqueTokenIds, HYDRATE_BOOK_CHUNK_SIZE)) {
      const summaries = await this.restClient.getOrderBooks(chunk);
      await this.loadFeeRates(chunk);

      for (const summary of summaries) {
        const bookState = toBookState(summary, this.feeRateByToken.get(summary.assetId));
        this.bookByToken.set(summary.assetId, bookState);
        this.recordHistory(summary.assetId, bookState);
        hydratedBooks.push({ ...bookState, dataAgeMs: msSince(bookState.updatedAtMs) });
      }
    }

    return hydratedBooks;
  }

  public ensureRealtime(assetIds: string[]): void {
    if (!this.marketSocket) {
      return;
    }

    const targetAssetIds = [...new Set(assetIds)].slice(0, this.config.polymarket.wsMaxAssets);
    const nextFingerprint = targetAssetIds.slice().sort().join(',');

    if (nextFingerprint === this.subscribedAssetFingerprint) {
      return;
    }

    this.subscribedAssetFingerprint = nextFingerprint;
    this.marketSocket.connect(targetAssetIds);
  }

  public getBook(tokenId: string): BookState | null {
    const snapshot = this.bookByToken.get(tokenId);

    if (!snapshot) {
      return null;
    }

    return {
      ...snapshot,
      dataAgeMs: msSince(snapshot.updatedAtMs),
    };
  }

  public getAllBooks(): BookState[] {
    return [...this.bookByToken.values()].map((snapshot) => ({
      ...snapshot,
      dataAgeMs: msSince(snapshot.updatedAtMs),
    }));
  }

  public getStatus(): { wsConnected: boolean; cachedBooks: number } {
    return {
      wsConnected: this.wsConnected,
      cachedBooks: this.bookByToken.size,
    };
  }

  public getSignalMetrics(tokenId: string): BookSignalMetrics | null {
    const snapshot = this.bookByToken.get(tokenId);

    if (!snapshot) {
      return null;
    }

    const history = this.historyByToken.get(tokenId) ?? [];
    const spanMs =
      history.length > 1 ? Math.max(1, history.at(-1)!.observedAtMs - history[0]!.observedAtMs) : 0;
    const updateFrequencyHz = history.length > 1 ? ((history.length - 1) * 1000) / spanMs : 0;
    let changes = 0;

    for (let index = 1; index < history.length; index += 1) {
      const previous = history[index - 1]!;
      const current = history[index]!;
      if (previous.bestAsk !== current.bestAsk || previous.bestBid !== current.bestBid) {
        changes += 1;
      }
    }

    return {
      sampleCount: history.length,
      updateFrequencyHz,
      bestAskVolatilityBps: computeVolatilityBps(history.map((point) => point.bestAsk)),
      bestBidVolatilityBps: computeVolatilityBps(history.map((point) => point.bestBid)),
      spreadBps: computeSpreadBps(
        numericPrice(snapshot.bids[0]?.price),
        numericPrice(snapshot.asks[0]?.price),
      ),
      churnScore: history.length > 1 ? changes / (history.length - 1) : 0,
      lastUpdateAgeMs: msSince(snapshot.updatedAtMs),
    };
  }

  public stop(): void {
    this.marketSocket?.disconnect();
  }

  private applySocketEvent(event: MarketSocketEvent): void {
    switch (event.event_type) {
      case 'book':
        {
          const nextSummary: OrderBookSummary = {
            market: event.market,
            assetId: event.asset_id,
            timestamp: event.timestamp,
            bids: event.bids,
            asks: event.asks,
          };

          if (event.hash) {
            nextSummary.hash = event.hash;
          }

          const nextBook = toBookState(nextSummary, this.feeRateByToken.get(event.asset_id));
          this.bookByToken.set(event.asset_id, nextBook);
          this.recordHistory(event.asset_id, nextBook);
          break;
        }
      case 'price_change':
        for (const priceChange of event.price_changes) {
          const current = this.bookByToken.get(priceChange.asset_id);

          if (!current) {
            continue;
          }

          const nextLevels =
            priceChange.side === 'BUY'
              ? {
                  bids: upsertLevel(current.bids, { price: priceChange.price, size: priceChange.size }, 'BUY'),
                  asks: current.asks,
                }
              : {
                  bids: current.bids,
                  asks: upsertLevel(current.asks, { price: priceChange.price, size: priceChange.size }, 'SELL'),
                };

          const nextBook = {
            ...current,
            ...nextLevels,
            updatedAtMs: parseTimestampMs(event.timestamp),
            dataAgeMs: 0,
          };

          this.bookByToken.set(priceChange.asset_id, nextBook);
          this.recordHistory(priceChange.asset_id, nextBook);
        }
        break;
      case 'tick_size_change': {
        const current = this.bookByToken.get(event.asset_id);

        if (current) {
          const nextBook = {
            ...current,
            tickSize: event.new_tick_size,
            updatedAtMs: parseTimestampMs(event.timestamp),
            dataAgeMs: 0,
          };
          this.bookByToken.set(event.asset_id, nextBook);
          this.recordHistory(event.asset_id, nextBook);
        }
        break;
      }
      case 'best_bid_ask': {
        const current = this.bookByToken.get(event.asset_id);

        if (current) {
          const nextBids =
            current.bids.length > 0
              ? [{ price: event.best_bid, size: current.bids[0]?.size ?? '0' }, ...current.bids.slice(1)]
              : [{ price: event.best_bid, size: '0' }];
          const nextAsks =
            current.asks.length > 0
              ? [{ price: event.best_ask, size: current.asks[0]?.size ?? '0' }, ...current.asks.slice(1)]
              : [{ price: event.best_ask, size: '0' }];

          const nextBook = {
            ...current,
            bids: sortBids(nextBids),
            asks: sortAsks(nextAsks),
            updatedAtMs: parseTimestampMs(event.timestamp),
            dataAgeMs: 0,
          };
          this.bookByToken.set(event.asset_id, nextBook);
          this.recordHistory(event.asset_id, nextBook);
        }
        break;
      }
      case 'market_resolved':
        for (const assetId of event.assets_ids ?? []) {
          const current = this.bookByToken.get(assetId);

          if (current) {
            this.bookByToken.set(assetId, { ...current, tradable: false });
          }
        }
        break;
      case 'new_market':
        break;
    }
  }

  private recordHistory(tokenId: string, snapshot: BookState): void {
    const nextPoint: BookHistoryPoint = {
      observedAtMs: snapshot.updatedAtMs,
      bestBid: numericPrice(snapshot.bids[0]?.price),
      bestAsk: numericPrice(snapshot.asks[0]?.price),
    };
    const existing = this.historyByToken.get(tokenId) ?? [];
    const lastPoint = existing.at(-1);
    const nextHistory =
      lastPoint &&
      lastPoint.observedAtMs === nextPoint.observedAtMs &&
      lastPoint.bestBid === nextPoint.bestBid &&
      lastPoint.bestAsk === nextPoint.bestAsk
        ? existing
        : [...existing, nextPoint].slice(-HISTORY_LIMIT);

    this.historyByToken.set(tokenId, nextHistory);
  }

  private static toLoggableError(error: unknown): Record<string, unknown> {
    if (error instanceof Error) {
      return {
        name: error.name,
        message: error.message,
      };
    }

    return {
      message: String(error),
    };
  }

  private async loadFeeRates(tokenIds: string[]): Promise<void> {
    const now = Date.now();
    if (now < this.feeRateEndpointCooldownUntil) {
      return;
    }
    this.feeRateEndpointCooldownUntil = 0;

    const missingFeeRateIds = tokenIds.filter((tokenId) => {
      if (this.feeRateByToken.has(tokenId)) {
        return false;
      }

      const lastFailureAt = this.feeRateFailureAtByToken.get(tokenId);
      return !lastFailureAt || now - lastFailureAt >= FEE_RATE_FAILURE_COOLDOWN_MS;
    }).slice(0, MAX_FEE_RATE_LOOKUPS_PER_HYDRATION);

    if (missingFeeRateIds.length === 0) {
      return;
    }

    let loadedCount = 0;
    let failedCount = 0;
    let firstError: Record<string, unknown> | null = null;
    const failedTokenIds: string[] = [];

    for (const chunk of chunkArray(missingFeeRateIds, FEE_RATE_CHUNK_SIZE)) {
      for (const tokenId of chunk) {
        if (Date.now() < this.feeRateEndpointCooldownUntil) {
          break;
        }

        try {
          const feeRate = await this.restClient.getFeeRate(tokenId);
          this.feeRateByToken.set(tokenId, feeRate);
          this.feeRateFailureAtByToken.delete(tokenId);
          this.feeRateFailureStreak = 0;
          loadedCount += 1;
        } catch (error) {
          const loggedError = BookService.toLoggableError(error);
          this.feeRateFailureAtByToken.set(tokenId, Date.now());
          this.feeRateFailureStreak += 1;
          failedCount += 1;
          failedTokenIds.push(tokenId);
          firstError ??= loggedError;

          if (this.feeRateFailureStreak >= FEE_RATE_ENDPOINT_FAILURE_STREAK_THRESHOLD) {
            this.feeRateEndpointCooldownUntil = Date.now() + FEE_RATE_ENDPOINT_COOLDOWN_MS;
            this.logger.warn(
              {
                loadedCount,
                failedCount,
                sampledFailedTokenIds: failedTokenIds.slice(0, 5),
                cooldownMs: FEE_RATE_ENDPOINT_COOLDOWN_MS,
                error: firstError,
              },
              'Fee rate endpoint appears unavailable, suspending fee-rate refresh',
            );
            break;
          }
        }
      }

      if (Date.now() < this.feeRateEndpointCooldownUntil) {
        break;
      }
    }

    if (failedCount > 0 && this.feeRateEndpointCooldownUntil === 0) {
      this.logger.warn(
        {
          loadedCount,
          failedCount,
          sampledFailedTokenIds: failedTokenIds.slice(0, 5),
          error: firstError,
        },
        'Fee rate refresh completed with partial failures',
      );
    }
  }
}
