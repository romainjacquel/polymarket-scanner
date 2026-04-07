import { describe, expect, it } from 'vitest';

import type { GammaMarketResponse, NormalizedMarket } from '@polymarket-scanner/types';

describe('normalizeBinaryMarket', () => {
  it('keeps YES/NO markets and extracts token ids', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { normalizeBinaryMarket } = await import('./index');
    const market: GammaMarketResponse = {
      id: '1',
      question: 'Will it rain tomorrow?',
      active: true,
      closed: false,
      outcomes: ['Yes', 'No'],
      clobTokenIds: ['yes-token', 'no-token'],
      category: 'Weather',
      tags: ['weather'],
    };

    const normalized = normalizeBinaryMarket(market);

    expect(normalized).not.toBeNull();
    expect(normalized?.tokens).toHaveLength(2);
    expect(normalized?.theme).toBe('weather');
  });

  it('rejects non-binary markets', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { normalizeBinaryMarket } = await import('./index');
    const market: GammaMarketResponse = {
      id: '1',
      question: 'Who wins?',
      outcomes: ['A', 'B', 'C'],
      clobTokenIds: ['a', 'b', 'c'],
    };

    expect(normalizeBinaryMarket(market)).toBeNull();
  });

  it('builds a token-to-market index from normalized markets', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { buildMarketIdByTokenId } = await import('./index');
    const markets: NormalizedMarket[] = [
      {
        id: 'gamma-market-1',
        question: 'Will it rain tomorrow?',
        slug: 'rain',
        category: 'Weather',
        theme: 'weather',
        active: true,
        closed: false,
        archived: false,
        enableOrderBook: true,
        negRisk: false,
        feesEnabled: true,
        tokens: [
          { tokenId: 'yes-token', outcome: 'YES', tradable: true },
          { tokenId: 'no-token', outcome: 'NO', tradable: true },
        ],
      },
    ];

    const index = buildMarketIdByTokenId(markets);

    expect(index.get('yes-token')).toBe('gamma-market-1');
    expect(index.get('no-token')).toBe('gamma-market-1');
  });
});
