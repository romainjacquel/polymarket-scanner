import Decimal from 'decimal.js';

import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { createLogger } from '@polymarket-scanner/logger';
import type {
  ArbitrageComputationInput,
  ArbitrageComputationResult,
  BookSignalMetrics,
  PriceLevel,
} from '@polymarket-scanner/types';
import { bpsToFraction, clampDecimal, ONE, ZERO } from '@polymarket-scanner/utils';

type OrderExecution = {
  filledQuantity: Decimal;
  totalCost: Decimal;
  weightedAveragePrice: Decimal;
  lastFillPrice: Decimal;
  maxLevelShare: Decimal;
};

function computeOrderExecution(levels: PriceLevel[], quantity: Decimal): OrderExecution {
  let remaining = quantity;
  let totalCost = ZERO;
  let lastFillPrice = ZERO;
  let maxLevelShare = ZERO;

  for (const level of levels) {
    if (remaining.lte(0)) {
      break;
    }

    const price = new Decimal(level.price);
    const size = new Decimal(level.size);
    const executed = Decimal.min(remaining, size);

    if (quantity.gt(0)) {
      maxLevelShare = Decimal.max(maxLevelShare, executed.div(quantity));
    }

    if (executed.gt(0)) {
      lastFillPrice = price;
    }

    totalCost = totalCost.add(executed.mul(price));
    remaining = remaining.sub(executed);
  }

  const filledQuantity = quantity.sub(remaining);

  return {
    filledQuantity,
    totalCost,
    weightedAveragePrice: filledQuantity.gt(0) ? totalCost.div(filledQuantity) : ZERO,
    lastFillPrice,
    maxLevelShare,
  };
}

function totalAvailableQuantity(levels: PriceLevel[]): Decimal {
  return levels.reduce((accumulator, level) => accumulator.add(new Decimal(level.size)), ZERO);
}

function findQuantityForBudget(
  yesLevels: PriceLevel[],
  noLevels: PriceLevel[],
  budget: Decimal,
): { quantity: Decimal; totalCost: Decimal } {
  const maxQuantity = Decimal.min(totalAvailableQuantity(yesLevels), totalAvailableQuantity(noLevels));

  if (maxQuantity.lte(0)) {
    return { quantity: ZERO, totalCost: ZERO };
  }

  const maxCost =
    computeOrderExecution(yesLevels, maxQuantity).totalCost.add(computeOrderExecution(noLevels, maxQuantity).totalCost);

  if (maxCost.lte(budget)) {
    return {
      quantity: maxQuantity,
      totalCost: maxCost,
    };
  }

  let low = ZERO;
  let high = maxQuantity;

  for (let iteration = 0; iteration < 36; iteration += 1) {
    const mid = low.add(high).div(2);
    const totalCost =
      computeOrderExecution(yesLevels, mid).totalCost.add(computeOrderExecution(noLevels, mid).totalCost);

    if (totalCost.lte(budget)) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const totalCost =
    computeOrderExecution(yesLevels, low).totalCost.add(computeOrderExecution(noLevels, low).totalCost);

  return {
    quantity: low,
    totalCost,
  };
}

function bestPrice(levels: PriceLevel[]): Decimal {
  return levels[0] ? new Decimal(levels[0].price) : ZERO;
}

function averageSignalMetric(
  yesSignal: BookSignalMetrics | null | undefined,
  noSignal: BookSignalMetrics | null | undefined,
  selector: (signal: BookSignalMetrics) => number,
): number {
  const values = [yesSignal, noSignal]
    .filter((signal): signal is BookSignalMetrics => Boolean(signal))
    .map(selector)
    .filter((value) => Number.isFinite(value));

  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function priceDegradationBps(weightedAveragePrice: Decimal, bestAsk: Decimal): Decimal {
  if (weightedAveragePrice.lte(0) || bestAsk.lte(0)) {
    return ZERO;
  }

  return clampDecimal(weightedAveragePrice.sub(bestAsk).div(bestAsk).mul(10_000), ZERO, new Decimal(10_000));
}

function computeBookInstabilityScore(input: {
  yesSignal: BookSignalMetrics | null | undefined;
  noSignal: BookSignalMetrics | null | undefined;
  maxDataAgeMs: number;
}): Decimal {
  const volatilityBps = averageSignalMetric(input.yesSignal, input.noSignal, (signal) => signal.bestAskVolatilityBps);
  const churnScore = averageSignalMetric(input.yesSignal, input.noSignal, (signal) => signal.churnScore);
  const spreadBps = averageSignalMetric(input.yesSignal, input.noSignal, (signal) => signal.spreadBps);
  const ageMs = Math.max(
    input.yesSignal?.lastUpdateAgeMs ?? 0,
    input.noSignal?.lastUpdateAgeMs ?? 0,
  );

  return clampDecimal(
    new Decimal(volatilityBps).div(120).mul(0.45)
      .add(new Decimal(churnScore).mul(0.25))
      .add(new Decimal(spreadBps).div(80).mul(0.1))
      .add(new Decimal(ageMs).div(input.maxDataAgeMs).mul(0.2)),
    ZERO,
    ONE,
  );
}

function computeLatencyShockBps(input: {
  delayMs: number;
  bestAskVolatilityBps: number;
  spreadBps: number;
  slippageEstimateBps: Decimal;
  bookInstabilityScore: Decimal;
  fillConcentrationScore: Decimal;
  updateFrequencyHz: number;
}): Decimal {
  const delayFactor = new Decimal(input.delayMs).div(1000);
  const updatePenalty = input.updateFrequencyHz < 0.4 ? new Decimal(12) : ZERO;

  return clampDecimal(
    new Decimal(input.bestAskVolatilityBps).mul(delayFactor).mul(0.55)
      .add(new Decimal(input.spreadBps).mul(0.08))
      .add(input.slippageEstimateBps.mul(0.25))
      .add(input.bookInstabilityScore.mul(65).mul(delayFactor.plus(0.5)))
      .add(input.fillConcentrationScore.mul(28))
      .add(updatePenalty),
    ZERO,
    new Decimal(400),
  );
}

function decimalToString(value: Decimal | null): string | null {
  return value ? value.toString() : null;
}

export class ArbEngineService {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'arb-engine-service' });

  public constructor(config = getConfig()) {
    this.config = config;
  }

  public compute(input: ArbitrageComputationInput): ArbitrageComputationResult {
    const targetBudget = new Decimal(input.targetSizeUsd);
    const { market, yesBook, noBook } = input;
    const reasons: string[] = [];
    const rejectedReasons: string[] = [];
    const reliabilityFlags: string[] = ['book_based'];

    if (!yesBook || !noBook) {
      return {
        marketId: market.id,
        yesTokenId: market.tokens[0]?.tokenId ?? '',
        noTokenId: market.tokens[1]?.tokenId ?? '',
        strategy: 'binary_yes_no',
        targetSizeUsd: input.targetSizeUsd,
        executable: false,
        stale: true,
        dataAgeMs: this.config.scan.maxDataAgeMs + 1,
        persistenceMs: 0,
        reasons,
        rejectedReasons: ['Missing orderbook data'],
        reliabilityFlags,
      };
    }

    const dataAgeMs = Math.max(yesBook.dataAgeMs, noBook.dataAgeMs);
    const stale = dataAgeMs > this.config.scan.maxDataAgeMs;

    if (stale) {
      rejectedReasons.push('Orderbook data is stale');
    } else {
      reliabilityFlags.push('fresh_data');
    }

    if (!market.active || market.closed || !yesBook.tradable || !noBook.tradable) {
      rejectedReasons.push('Market is not tradable');
    } else {
      reliabilityFlags.push('tradable_market');
    }

    if (!yesBook.tickSize || !noBook.tickSize) {
      rejectedReasons.push('Tick size is unknown');
    } else {
      reliabilityFlags.push('tick_size_known');
    }

    if (yesBook.feeRateBps === null || yesBook.feeRateBps === undefined) {
      rejectedReasons.push('YES fee rate is unknown');
    }

    if (noBook.feeRateBps === null || noBook.feeRateBps === undefined) {
      rejectedReasons.push('NO fee rate is unknown');
    }

    if (rejectedReasons.every((reason) => !reason.includes('fee rate'))) {
      reliabilityFlags.push('fees_known');
    }

    const bestAskYes = yesBook.asks[0]?.price;
    const bestAskNo = noBook.asks[0]?.price;

    if (!bestAskYes || !bestAskNo) {
      rejectedReasons.push('Missing executable asks');
    }

    const budgetFill = findQuantityForBudget(yesBook.asks, noBook.asks, targetBudget);
    const quantity = budgetFill.quantity;

    if (quantity.lte(0)) {
      rejectedReasons.push('No executable size available');
    }

    const yesExecution = computeOrderExecution(yesBook.asks, quantity);
    const noExecution = computeOrderExecution(noBook.asks, quantity);

    const enoughDepth = budgetFill.totalCost.gte(targetBudget.minus(0.01));
    if (!enoughDepth) {
      rejectedReasons.push('Insufficient book depth for target size');
    }

    const yesMinOrderSize = yesBook.minOrderSize ? new Decimal(yesBook.minOrderSize) : null;
    const noMinOrderSize = noBook.minOrderSize ? new Decimal(noBook.minOrderSize) : null;

    if ((yesMinOrderSize && quantity.lt(yesMinOrderSize)) || (noMinOrderSize && quantity.lt(noMinOrderSize))) {
      rejectedReasons.push('Target size falls below minimum order size');
    }

    const askYesAvg = yesExecution.weightedAveragePrice;
    const askNoAvg = noExecution.weightedAveragePrice;
    const grossCost = askYesAvg.add(askNoAvg);

    const feeRateYes = bpsToFraction(yesBook.feeRateBps ?? 0);
    const feeRateNo = bpsToFraction(noBook.feeRateBps ?? 0);
    const totalFee = yesExecution.totalCost.mul(feeRateYes).add(noExecution.totalCost.mul(feeRateNo));
    const feeCost = quantity.gt(0) ? totalFee.div(quantity) : ZERO;

    const availableYes = totalAvailableQuantity(yesBook.asks);
    const availableNo = totalAvailableQuantity(noBook.asks);
    const utilization = Decimal.max(
      availableYes.gt(0) ? quantity.div(availableYes) : ONE,
      availableNo.gt(0) ? quantity.div(availableNo) : ONE,
    );
    const liquidityFillRatio = targetBudget.gt(0)
      ? clampDecimal(budgetFill.totalCost.div(targetBudget), ZERO, ONE)
      : ZERO;
    const degradationYesBps = priceDegradationBps(askYesAvg, bestPrice(yesBook.asks));
    const degradationNoBps = priceDegradationBps(askNoAvg, bestPrice(noBook.asks));
    const priceDegradation = degradationYesBps.add(degradationNoBps).div(2);
    const fillConcentrationScore = yesExecution.maxLevelShare.add(noExecution.maxLevelShare).div(2);
    const bestAskVolatilityBps = averageSignalMetric(
      input.yesSignal,
      input.noSignal,
      (signal) => signal.bestAskVolatilityBps,
    );
    const spreadBps = averageSignalMetric(input.yesSignal, input.noSignal, (signal) => signal.spreadBps);
    const updateFrequencyHz = averageSignalMetric(input.yesSignal, input.noSignal, (signal) => signal.updateFrequencyHz);
    const bookInstabilityScore = computeBookInstabilityScore({
      yesSignal: input.yesSignal,
      noSignal: input.noSignal,
      maxDataAgeMs: this.config.scan.maxDataAgeMs,
    });

    const slippageEstimateBps = clampDecimal(
      priceDegradation.mul(0.65)
        .add(utilization.mul(40))
        .add(fillConcentrationScore.mul(35))
        .add(new Decimal(bestAskVolatilityBps).mul(0.25))
        .add(new Decimal(spreadBps).mul(0.1))
        .add(bookInstabilityScore.mul(25)),
      ZERO,
      new Decimal(300),
    );

    const staticBufferFraction = bpsToFraction(
      this.config.scan.roundingBufferBps +
        this.config.scan.bookDriftBufferBps +
        this.config.scan.staleDataBufferBps,
    );
    const executionDegradationBps = computeLatencyShockBps({
      delayMs: 250,
      bestAskVolatilityBps,
      spreadBps,
      slippageEstimateBps,
      bookInstabilityScore,
      fillConcentrationScore,
      updateFrequencyHz,
    });
    const totalBufferFraction = staticBufferFraction
      .add(bpsToFraction(slippageEstimateBps))
      .add(bpsToFraction(executionDegradationBps));
    const bufferCost = grossCost.mul(totalBufferFraction);
    const netCost = grossCost.add(feeCost).add(bufferCost);
    const netEdge = ONE.sub(netCost);
    const roi = netCost.gt(0) ? netEdge.div(netCost) : ZERO;
    const edgeAfter500msEstimate = netEdge.sub(
      bpsToFraction(
        computeLatencyShockBps({
          delayMs: 500,
          bestAskVolatilityBps,
          spreadBps,
          slippageEstimateBps,
          bookInstabilityScore,
          fillConcentrationScore,
          updateFrequencyHz,
        }),
      ),
    );
    const edgeAfter1000msEstimate = netEdge.sub(
      bpsToFraction(
        computeLatencyShockBps({
          delayMs: 1000,
          bestAskVolatilityBps,
          spreadBps,
          slippageEstimateBps,
          bookInstabilityScore,
          fillConcentrationScore,
          updateFrequencyHz,
        }),
      ),
    );
    const expectedNetProfitUsd = quantity.gt(0) ? quantity.mul(netEdge) : ZERO;
    const minNetEdgeFraction = bpsToFraction(this.config.scan.minNetEdgeBps);

    if (netEdge.lte(minNetEdgeFraction)) {
      rejectedReasons.push('Net edge is below the configured minimum');
    }

    if (edgeAfter500msEstimate.lte(0)) {
      rejectedReasons.push('Latency simulation turns the edge negative within 500ms');
    }

    if (rejectedReasons.length === 0) {
      reasons.push(`Expected net profit $${expectedNetProfitUsd.toDecimalPlaces(2).toString()}`);
      reasons.push(`Net edge ${netEdge.mul(10_000).toDecimalPlaces(0).toString()}bps after fees and dynamic buffers`);
      reasons.push(`Estimated edge after 500ms ${edgeAfter500msEstimate.mul(10_000).toDecimalPlaces(0).toString()}bps`);
    } else {
      this.logger.debug({ rejectedReasons, marketId: market.id }, 'Opportunity did not pass baseline checks');
    }

    return {
      marketId: market.id,
      yesTokenId: market.tokens.find((token) => token.outcome.toUpperCase() === 'YES')?.tokenId ?? yesBook.assetId,
      noTokenId: market.tokens.find((token) => token.outcome.toUpperCase() === 'NO')?.tokenId ?? noBook.assetId,
      strategy: 'binary_yes_no',
      targetSizeUsd: input.targetSizeUsd,
      executable: rejectedReasons.length === 0,
      stale,
      dataAgeMs,
      bestAskYes: bestAskYes ?? null,
      bestAskNo: bestAskNo ?? null,
      askYesAvg: quantity.gt(0) ? askYesAvg.toString() : null,
      askNoAvg: quantity.gt(0) ? askNoAvg.toString() : null,
      grossCost: quantity.gt(0) ? grossCost.toString() : null,
      feeCost: quantity.gt(0) ? feeCost.toString() : null,
      bufferCost: quantity.gt(0) ? bufferCost.toString() : null,
      netCost: quantity.gt(0) ? netCost.toString() : null,
      netEdge: quantity.gt(0) ? netEdge.toString() : null,
      roi: quantity.gt(0) ? roi.toString() : null,
      executableLiquidityUsd: budgetFill.totalCost.toString(),
      expectedNetProfitUsd: quantity.gt(0) ? expectedNetProfitUsd.toString() : null,
      edgeAfter500msEstimate: quantity.gt(0) ? edgeAfter500msEstimate.toString() : null,
      edgeAfter1000msEstimate: quantity.gt(0) ? edgeAfter1000msEstimate.toString() : null,
      slippageEstimateBps: quantity.gt(0) ? slippageEstimateBps.toDecimalPlaces(0).toNumber() : null,
      bookInstabilityScore: decimalToString(bookInstabilityScore),
      fillConcentrationScore: quantity.gt(0) ? fillConcentrationScore.toString() : null,
      liquidityFillRatio: quantity.gt(0) ? liquidityFillRatio.toString() : null,
      priceDegradationBps: quantity.gt(0) ? priceDegradation.toDecimalPlaces(0).toNumber() : null,
      persistenceMs: 0,
      reasons,
      rejectedReasons,
      reliabilityFlags,
    };
  }
}

export function isOpportunityLive(result: ArbitrageComputationResult): boolean {
  return result.executable && !result.stale && (result.netEdge ? new Decimal(result.netEdge).gt(0) : false);
}
