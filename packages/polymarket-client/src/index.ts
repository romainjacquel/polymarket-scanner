import { EventEmitter } from 'node:events';

import WebSocket, { type RawData } from 'ws';
import { z } from 'zod';

import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { createLogger } from '@polymarket-scanner/logger';
import type {
  FeeRateResponse,
  GammaEventResponse,
  GammaMarketResponse,
  OrderBookSummary,
} from '@polymarket-scanner/types';
import { fetchJson, SimpleCircuitBreaker } from '@polymarket-scanner/utils';

const bookSchema = z
  .object({
    market: z.string(),
    asset_id: z.string(),
    timestamp: z.string(),
    hash: z.string().optional(),
    bids: z.array(z.object({ price: z.string(), size: z.string() })),
    asks: z.array(z.object({ price: z.string(), size: z.string() })),
    min_order_size: z.string().optional().nullable(),
    tick_size: z.string().optional().nullable(),
  })
  .transform((value): OrderBookSummary => {
    const summary: OrderBookSummary = {
      market: value.market,
      assetId: value.asset_id,
      timestamp: value.timestamp,
      bids: value.bids,
      asks: value.asks,
    };

    if (value.hash) summary.hash = value.hash;
    if (value.min_order_size) summary.minOrderSize = value.min_order_size;
    if (value.tick_size) summary.tickSize = value.tick_size;

    return summary;
  });

const feeRateSchema = z
  .object({
    base_fee: z.coerce.number().int(),
  })
  .transform(
    (value): FeeRateResponse => ({
      baseFee: value.base_fee,
    }),
  );

const priceLevelSchema = z.object({
  price: z.string(),
  size: z.string(),
});

const marketBookEventSchema = z.object({
  event_type: z.literal('book'),
  asset_id: z.string(),
  market: z.string(),
  bids: z.array(priceLevelSchema),
  asks: z.array(priceLevelSchema),
  timestamp: z.string(),
  hash: z.string().optional(),
});

const marketPriceChangeEventSchema = z.object({
  event_type: z.literal('price_change'),
  market: z.string(),
  timestamp: z.string(),
  price_changes: z.array(
    z.object({
      asset_id: z.string(),
      price: z.string(),
      size: z.string(),
      side: z.enum(['BUY', 'SELL']),
      hash: z.string().optional(),
      best_bid: z.string().optional(),
      best_ask: z.string().optional(),
    }),
  ),
});

const tickSizeChangeSchema = z.object({
  event_type: z.literal('tick_size_change'),
  asset_id: z.string(),
  market: z.string(),
  old_tick_size: z.string(),
  new_tick_size: z.string(),
  timestamp: z.string(),
});

const bestBidAskSchema = z.object({
  event_type: z.literal('best_bid_ask'),
  asset_id: z.string(),
  market: z.string(),
  best_bid: z.string(),
  best_ask: z.string(),
  spread: z.string(),
  timestamp: z.string(),
});

const marketResolvedSchema = z.object({
  event_type: z.literal('market_resolved'),
  market: z.string(),
  assets_ids: z.array(z.string()).optional(),
  timestamp: z.string(),
});

const newMarketSchema = z.object({
  event_type: z.literal('new_market'),
  market: z.string(),
  assets_ids: z.array(z.string()).optional(),
  outcomes: z.array(z.string()).optional(),
  timestamp: z.string(),
});

export type MarketSocketEvent =
  | z.infer<typeof marketBookEventSchema>
  | z.infer<typeof marketPriceChangeEventSchema>
  | z.infer<typeof tickSizeChangeSchema>
  | z.infer<typeof bestBidAskSchema>
  | z.infer<typeof marketResolvedSchema>
  | z.infer<typeof newMarketSchema>;

function buildUrl(baseUrl: string, path: string, query?: Record<string, string | number | boolean | undefined>) {
  const url = new URL(path, baseUrl);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

function getEventType(item: unknown): string | undefined {
  if (typeof item !== 'object' || item === null) {
    return undefined;
  }

  const candidate = item as Record<string, unknown>;
  return typeof candidate.event_type === 'string' ? candidate.event_type : undefined;
}

function parseEvent(payload: unknown): MarketSocketEvent[] {
  const items = Array.isArray(payload) ? payload : [payload];
  const events: MarketSocketEvent[] = [];

  for (const item of items) {
    const eventType = getEventType(item);

    switch (eventType) {
      case 'book':
        events.push(marketBookEventSchema.parse(item));
        break;
      case 'price_change':
        events.push(marketPriceChangeEventSchema.parse(item));
        break;
      case 'tick_size_change':
        events.push(tickSizeChangeSchema.parse(item));
        break;
      case 'best_bid_ask':
        events.push(bestBidAskSchema.parse(item));
        break;
      case 'market_resolved':
        events.push(marketResolvedSchema.parse(item));
        break;
      case 'new_market':
        events.push(newMarketSchema.parse(item));
        break;
      default:
        break;
    }
  }

  return events;
}

export class PolymarketRestClient {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'polymarket-rest-client' });

  private readonly breaker: SimpleCircuitBreaker;

  public constructor(config = getConfig()) {
    this.config = config;
    this.breaker = new SimpleCircuitBreaker(
      config.polymarket.circuitBreakerThreshold,
      config.polymarket.circuitBreakerCooldownMs,
    );
  }

  private async requestJson<T>(
    url: string,
    init: RequestInit & { timeoutMs?: number } = {},
  ): Promise<T> {
    if (!this.breaker.canRequest()) {
      throw new Error('Polymarket circuit breaker is open');
    }

    try {
      const headers = init.headers ?? { 'content-type': 'application/json' };
      const response = await fetchJson<T>(url, {
        timeoutMs: init.timeoutMs ?? this.config.polymarket.requestTimeoutMs,
        retries: this.config.polymarket.requestRetries,
        headers,
        ...(init.method ? { method: init.method } : {}),
        ...(init.body !== undefined && init.body !== null ? { body: init.body } : {}),
      });

      this.breaker.markSuccess();
      return response;
    } catch (error) {
      this.breaker.markFailure();
      this.logger.warn({ error, url }, 'Polymarket request failed');
      throw error;
    }
  }

  public async listMarkets(params: {
    active?: boolean;
    closed?: boolean;
    archived?: boolean;
    limit?: number;
  }): Promise<GammaMarketResponse[]> {
    const url = buildUrl(`${this.config.polymarket.gammaApiUrl}/`, '/markets', {
      active: params.active,
      closed: params.closed,
      archived: params.archived,
      limit: params.limit,
    });

    return z.array(z.object({ id: z.string(), question: z.string() }).passthrough()).parse(
      await this.requestJson<GammaMarketResponse[]>(url),
    );
  }

  public async listEvents(params: { limit?: number } = {}): Promise<GammaEventResponse[]> {
    const url = buildUrl(`${this.config.polymarket.gammaApiUrl}/`, '/events', {
      limit: params.limit,
    });

    return z.array(z.object({ id: z.string() }).passthrough()).parse(
      await this.requestJson<GammaEventResponse[]>(url),
    );
  }

  public async getOrderBooks(tokenIds: string[]): Promise<OrderBookSummary[]> {
    if (tokenIds.length === 0) {
      return [];
    }

    const url = buildUrl(`${this.config.polymarket.clobApiUrl}/`, '/books');
    const response = await this.requestJson<unknown[]>(url, {
      method: 'POST',
      body: JSON.stringify(tokenIds.map((tokenId) => ({ token_id: tokenId }))),
    });

    return z.array(bookSchema).parse(response);
  }

  public async getFeeRate(tokenId: string): Promise<number> {
    const url = buildUrl(`${this.config.polymarket.clobApiUrl}/`, '/fee-rate', {
      token_id: tokenId,
    });

    const response = await this.requestJson<unknown>(url);
    return feeRateSchema.parse(response).baseFee;
  }
}

export class PolymarketMarketSocket extends EventEmitter {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'polymarket-market-socket' });

  private socket: WebSocket | undefined;

  private reconnectTimer: NodeJS.Timeout | undefined;

  private subscribedAssetIds: string[] = [];

  public constructor(config = getConfig()) {
    super();
    this.config = config;
  }

  public get isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  public connect(assetIds: string[]): void {
    this.disconnect();
    this.subscribedAssetIds = assetIds;

    if (assetIds.length === 0) {
      return;
    }

    const socket = new WebSocket(this.config.polymarket.wsUrl);
    this.socket = socket;

    socket.on('open', () => {
      this.logger.info({ assetCount: assetIds.length }, 'Connected to Polymarket market socket');
      socket.send(
        JSON.stringify({
          type: 'market',
          assets_ids: assetIds,
          custom_feature_enabled: true,
        }),
      );
      this.emit('connected');
    });

    socket.on('message', (data: RawData) => {
      try {
        const payload =
          typeof data === 'string'
            ? data
            : data instanceof Buffer
              ? data.toString('utf8')
              : data instanceof ArrayBuffer
                ? Buffer.from(new Uint8Array(data)).toString('utf8')
                : Array.isArray(data)
                  ? Buffer.concat(data).toString('utf8')
                  : Buffer.from(data).toString('utf8');
        const parsed = parseEvent(JSON.parse(payload) as unknown);

        for (const event of parsed) {
          this.emit('event', event);
        }
      } catch (error) {
        this.logger.warn({ error }, 'Failed to parse market socket payload');
      }
    });

    socket.on('close', () => {
      this.emit('disconnected');
      this.logger.warn('Market socket closed, scheduling reconnect');
      this.scheduleReconnect();
    });

    socket.on('error', (error: Error) => {
      this.logger.warn({ error }, 'Market socket error');
    });
  }

  public disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }

    this.socket?.removeAllListeners();
    this.socket?.close();
    this.socket = undefined;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.subscribedAssetIds.length === 0) {
      return;
    }

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect(this.subscribedAssetIds);
    }, 2_000);
  }
}
