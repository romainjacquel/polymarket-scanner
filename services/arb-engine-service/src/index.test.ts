import { describe, expect, it } from 'vitest';

import { loadConfig } from '@polymarket-scanner/config';
import type { ArbitrageComputationInput } from '@polymarket-scanner/types';

import { ArbEngineService } from './index';

const engine = new ArbEngineService(
  loadConfig({
    NODE_ENV: 'test',
    PORT: '3000',
    WEB_PORT: '5173',
    API_BASE_URL: 'http://localhost:3000',
    WEB_APP_URL: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public',
    REDIS_URL: 'redis://localhost:6379',
    EMAIL_FROM: 'alerts@example.com',
    EMAIL_TO: 'alerts@example.com',
  }),
);

const baseInput: ArbitrageComputationInput = {
  market: {
    id: 'market-1',
    question: 'Test market',
    active: true,
    closed: false,
    archived: false,
    enableOrderBook: true,
    negRisk: false,
    feesEnabled: true,
    tokens: [
      { tokenId: 'yes', outcome: 'YES', tradable: true, tickSize: '0.01', minOrderSize: '1', feeRateBps: 30 },
      { tokenId: 'no', outcome: 'NO', tradable: true, tickSize: '0.01', minOrderSize: '1', feeRateBps: 30 },
    ],
  },
  targetSizeUsd: '100',
  yesBook: {
    market: 'market-1',
    assetId: 'yes',
    timestamp: new Date().toISOString(),
    bids: [{ price: '0.47', size: '500' }],
    asks: [{ price: '0.48', size: '500' }],
    minOrderSize: '1',
    tickSize: '0.01',
    feeRateBps: 30,
    updatedAtMs: Date.now(),
    dataAgeMs: 10,
    tradable: true,
  },
  noBook: {
    market: 'market-1',
    assetId: 'no',
    timestamp: new Date().toISOString(),
    bids: [{ price: '0.48', size: '500' }],
    asks: [{ price: '0.49', size: '500' }],
    minOrderSize: '1',
    tickSize: '0.01',
    feeRateBps: 30,
    updatedAtMs: Date.now(),
    dataAgeMs: 10,
    tradable: true,
  },
};

describe('ArbEngineService', () => {
  it('computes a positive executable opportunity', () => {
    const result = engine.compute(baseInput);

    expect(result.executable).toBe(true);
    expect(result.netEdge).not.toBeNull();
    expect(Number(result.netEdge ?? 0)).toBeGreaterThan(0);
  });

  it('rejects stale books', () => {
    const result = engine.compute({
      ...baseInput,
      yesBook: {
        ...baseInput.yesBook!,
        dataAgeMs: 9_999,
      },
    });

    expect(result.executable).toBe(false);
    expect(result.rejectedReasons).toContain('Orderbook data is stale');
  });

  it('rejects opportunities without enough executable depth for the target budget', () => {
    const result = engine.compute({
      ...baseInput,
      yesBook: {
        ...baseInput.yesBook!,
        asks: [{ price: '0.48', size: '10' }],
      },
      noBook: {
        ...baseInput.noBook!,
        asks: [{ price: '0.49', size: '10' }],
      },
    });

    expect(result.executable).toBe(false);
    expect(result.rejectedReasons).toContain('Insufficient book depth for target size');
  });

  it('rejects opportunities when fee rates are unavailable', () => {
    const result = engine.compute({
      ...baseInput,
      yesBook: {
        ...baseInput.yesBook!,
        feeRateBps: null,
      },
    });

    expect(result.executable).toBe(false);
    expect(result.rejectedReasons).toContain('YES fee rate is unknown');
  });
});
