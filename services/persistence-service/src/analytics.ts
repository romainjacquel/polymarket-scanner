import type Decimal from 'decimal.js';

import type { HistoricalSignalProfile } from '@polymarket-scanner/types';
import { clampDecimal, ONE, toDecimal, ZERO } from '@polymarket-scanner/utils';

export interface SignalAnalyticsLookupInput {
  marketId?: string | null;
  theme?: string | null;
  category?: string | null;
  targetSizeUsd: string;
  netEdge?: string | null;
  slippageEstimateBps?: number | null;
  liquidityFillRatio?: string | null;
}

export function bucketTargetSize(targetSizeUsd: string): string {
  const size = Number(targetSizeUsd);

  if (size <= 100) {
    return 'small';
  }

  if (size <= 250) {
    return 'medium';
  }

  return 'large';
}

export function bucketEdge(netEdge?: string | null): string {
  const edgeBps = toDecimal(netEdge).mul(10_000).toNumber();

  if (edgeBps < 20) {
    return 'thin';
  }

  if (edgeBps < 50) {
    return 'narrow';
  }

  if (edgeBps < 100) {
    return 'workable';
  }

  if (edgeBps < 200) {
    return 'strong';
  }

  return 'elite';
}

export function bucketLiquidity(input: {
  slippageEstimateBps?: number | null;
  liquidityFillRatio?: string | null;
}): string {
  const fillRatio = clampDecimal(toDecimal(input.liquidityFillRatio), ZERO, ONE).toNumber();
  const slippageEstimateBps = input.slippageEstimateBps ?? 0;

  if (fillRatio < 0.95 || slippageEstimateBps >= 80) {
    return 'fragile';
  }

  if (fillRatio < 0.99 || slippageEstimateBps >= 40) {
    return 'stretched';
  }

  if (slippageEstimateBps >= 20) {
    return 'clean';
  }

  return 'deep';
}

export function buildSignalAnalyticsBucket(input: SignalAnalyticsLookupInput) {
  const targetSizeBucket = bucketTargetSize(input.targetSizeUsd);
  const edgeBucket = bucketEdge(input.netEdge);
  const liquidityBucket = bucketLiquidity(input);
  const theme = input.theme?.trim() || 'unknown';
  const category = input.category?.trim() || 'unknown';
  const marketPart = input.marketId?.trim() || 'global';
  const bucketKey = [marketPart, theme, category, targetSizeBucket, edgeBucket, liquidityBucket].join(':');

  return {
    bucketKey,
    targetSizeBucket,
    edgeBucket,
    liquidityBucket,
  };
}

export function createDefaultHistoricalSignalProfile(
  bucketKey: string,
  fallbackConversionScore: Decimal.Value = 0.5,
): HistoricalSignalProfile {
  const conversion = clampDecimal(toDecimal(fallbackConversionScore), ZERO, ONE).toString();

  return {
    bucketKey,
    sampleCount: 0,
    conversionScore: conversion,
    falsePositiveRate: '0.5',
    avgObservedLifetimeMs: 0,
    profitableAfter500msRate: conversion,
    profitableAfter1000msRate: conversion,
    avgDecay500msBps: null,
    avgDecay1000msBps: null,
  };
}
