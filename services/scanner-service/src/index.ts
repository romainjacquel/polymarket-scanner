import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { createLogger } from '@polymarket-scanner/logger';
import { PolymarketRestClient } from '@polymarket-scanner/polymarket-client';
import type { GammaMarketResponse, MarketTokenDescriptor, NormalizedMarket } from '@polymarket-scanner/types';

import { AlertService } from '@polymarket-scanner/alert-service';
import { ArbEngineService, isOpportunityLive } from '@polymarket-scanner/arb-engine-service';
import { BookService } from '@polymarket-scanner/book-service';
import { HealthService } from '@polymarket-scanner/health-service';
import { PersistenceService } from '@polymarket-scanner/persistence-service';
import { ScoreService } from '@polymarket-scanner/score-service';
import { evaluateCandidateDiagnostics, ScanDiagnosticsCollector } from './diagnostics';

function parseMaybeArray(value: string[] | string | null | undefined): string[] {
  if (!value) {
    return [];
  }

  if (Array.isArray(value)) {
    return value;
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
}

function buildTokens(rawMarket: GammaMarketResponse): MarketTokenDescriptor[] {
  if (Array.isArray(rawMarket.tokens) && rawMarket.tokens.length > 0) {
    return rawMarket.tokens
      .map((token) => ({
        tokenId: token.tokenId ?? token.token_id ?? '',
        outcome: token.outcome ?? '',
        tradable: true,
      }))
      .filter((token) => token.tokenId && token.outcome);
  }

  const tokenIds = parseMaybeArray(rawMarket.clobTokenIds);
  const outcomes = parseMaybeArray(rawMarket.outcomes);

  return outcomes.map((outcome, index) => ({
    tokenId: tokenIds[index] ?? '',
    outcome,
    tradable: true,
  }));
}

export function buildMarketIdByTokenId(markets: NormalizedMarket[]): Map<string, string> {
  const marketIdByTokenId = new Map<string, string>();

  for (const market of markets) {
    for (const token of market.tokens) {
      marketIdByTokenId.set(token.tokenId, market.id);
    }
  }

  return marketIdByTokenId;
}

export function normalizeBinaryMarket(rawMarket: GammaMarketResponse): NormalizedMarket | null {
  const tokens = buildTokens(rawMarket);

  if (tokens.length !== 2) {
    return null;
  }

  const upperOutcomes = tokens.map((token) => token.outcome.toUpperCase());
  const hasYesNo = upperOutcomes.includes('YES') && upperOutcomes.includes('NO');

  if (!hasYesNo) {
    return null;
  }

  return {
    id: rawMarket.id,
    eventId: rawMarket.eventId ?? null,
    question: rawMarket.question,
    slug: rawMarket.slug ?? null,
    category: rawMarket.category ?? null,
    theme: rawMarket.tags?.[0] ?? rawMarket.category ?? rawMarket.events?.[0]?.category ?? null,
    active: rawMarket.active ?? true,
    closed: rawMarket.closed ?? false,
    archived: rawMarket.archived ?? false,
    enableOrderBook: rawMarket.enableOrderBook ?? true,
    negRisk: rawMarket.negRisk ?? false,
    feesEnabled: rawMarket.feesEnabled ?? true,
    endDate: rawMarket.endDate ?? null,
    tokens,
  };
}

export class ScannerOrchestrator {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'scanner-service' });

  private readonly restClient: PolymarketRestClient;

  private readonly bookService: BookService;

  private readonly arbEngine: ArbEngineService;

  private readonly scoreService: ScoreService;

  private readonly persistence: PersistenceService;

  private readonly alertService: AlertService;

  private readonly healthService: HealthService;

  private lastRunAt?: string;

  private lastAnalyticsRefreshAt?: number;

  private lastDiagnosticsPersistAt?: number;

  public constructor(config = getConfig()) {
    this.config = config;
    this.restClient = new PolymarketRestClient(config);
    this.bookService = new BookService(config, this.restClient);
    this.persistence = new PersistenceService();
    this.arbEngine = new ArbEngineService(config);
    this.scoreService = new ScoreService(config);
    this.alertService = new AlertService(this.persistence, config);
    this.healthService = new HealthService(this.persistence);
  }

  public async runOnce(): Promise<void> {
    const rawMarkets = await this.restClient.listMarkets({
      active: true,
      closed: false,
      archived: false,
      limit: this.config.scan.marketLimit,
    });
    const markets = rawMarkets.map(normalizeBinaryMarket).filter((market): market is NormalizedMarket => Boolean(market));
    const diagnostics = this.config.diagnostics.enabled ? new ScanDiagnosticsCollector(this.config) : null;

    this.logger.info({ marketCount: markets.length }, 'Discovered binary Polymarket markets');
    diagnostics?.recordRawMarkets(rawMarkets, markets.length);
    diagnostics?.recordThemeMarkets(markets);
    await this.persistence.upsertMarkets(markets);
    this.logger.info({ marketCount: markets.length }, 'Persisted market catalogue');

    const marketIdByTokenId = buildMarketIdByTokenId(markets);
    const tokenIds = markets.flatMap((market) => market.tokens.map((token) => token.tokenId));
    const books = await this.bookService.hydrateBooks(tokenIds);
    this.logger.info({ tokenCount: tokenIds.length, hydratedBooks: books.length }, 'Hydrated order books');
    await this.persistence.saveBookSnapshots(books, marketIdByTokenId);
    this.logger.info({ snapshotCount: books.length }, 'Persisted order book snapshots');

    let evaluatedOpportunities = 0;
    for (const market of markets) {
      const yesToken = market.tokens.find((token) => token.outcome.toUpperCase() === 'YES');
      const noToken = market.tokens.find((token) => token.outcome.toUpperCase() === 'NO');

      if (!yesToken || !noToken) {
        continue;
      }

      const yesBook = this.bookService.getBook(yesToken.tokenId);
      const noBook = this.bookService.getBook(noToken.tokenId);
      const yesSignal = this.bookService.getSignalMetrics(yesToken.tokenId);
      const noSignal = this.bookService.getSignalMetrics(noToken.tokenId);

      for (const targetSizeUsd of this.config.scan.targetSizesUsd) {
        try {
          const result = this.arbEngine.compute({
            market,
            yesBook,
            noBook,
            targetSizeUsd,
            yesSignal,
            noSignal,
          });

          const signalKey = `${market.id}:${result.strategy}:${targetSizeUsd}`;
          const previous = await this.persistence.findOpenOpportunityBySignalKey(signalKey);
          const live = isOpportunityLive(result);
          const observedAt = new Date();
          const detectedAt = previous ? new Date(previous.detectedAt) : observedAt;
          const persistenceMs = previous || live ? observedAt.getTime() - detectedAt.getTime() : 0;
          const consecutiveObservations = live
            ? (previous?.status === 'open'
                ? (previous.consecutiveObservations ?? previous.observationCount ?? previous.observations?.length ?? 0)
                : 0) + 1
            : 0;
          result.persistenceMs = persistenceMs;
          result.consecutiveObservations = consecutiveObservations;
          const netEdgeBps = Number(result.netEdge ?? 0) * 10_000;
          const persistSignal =
            Boolean(previous) || (live && netEdgeBps >= this.config.history.minPersistedNetEdgeBps);

          const historicalProfile = await this.persistence.getHistoricalSignalProfile({
            marketId: market.id,
            theme: market.theme ?? null,
            category: market.category ?? null,
            targetSizeUsd,
            netEdge: result.netEdge ?? null,
            slippageEstimateBps: result.slippageEstimateBps ?? null,
            liquidityFillRatio: result.liquidityFillRatio ?? null,
          });
          const score = this.scoreService.score(result, market, {
            consecutiveObservations,
            previousOpportunity: previous,
            historicalProfile,
          });
          const diagnosticsEvaluation = diagnostics
            ? evaluateCandidateDiagnostics(market, result, score, this.config)
            : null;

          diagnostics?.recordCandidate({
            market,
            targetSizeUsd,
            result,
            score,
            displayEligible: diagnosticsEvaluation?.displayEligible ?? false,
            alertEligible: diagnosticsEvaluation?.alertEligible ?? false,
            profileEvaluations: diagnosticsEvaluation?.profileEvaluations ?? [],
          });

          const opportunity = await this.persistence.upsertOpportunity({
            signalKey,
            previousOpportunity: previous,
            market,
            result,
            score,
            detectedAt,
            observedAt,
            status: live ? 'open' : 'closed',
            consecutiveObservations,
            persistSignal,
          });

          if (live && opportunity) {
            await this.alertService.maybeSendOpportunityAlert(opportunity);
          }
        } catch (error) {
          diagnostics?.recordInternalError(market, targetSizeUsd);
          this.logger.warn(
            {
              error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) },
              marketId: market.id,
              targetSizeUsd,
            },
            'Candidate evaluation failed',
          );
        }

        evaluatedOpportunities += 1;
      }
    }

    this.logger.info({ evaluatedOpportunities }, 'Evaluated scan opportunities');

    if (
      !this.lastAnalyticsRefreshAt ||
      Date.now() - this.lastAnalyticsRefreshAt >= this.config.analytics.refreshIntervalMs
    ) {
      this.logger.info(
        { lookbackHours: this.config.analytics.lookbackHours },
        'Refreshing signal analytics buckets',
      );
      const bucketCount = await this.persistence.refreshSignalAnalytics({
        lookbackHours: this.config.analytics.lookbackHours,
        durabilityMs: this.config.scan.minPersistenceMs,
      });
      this.lastAnalyticsRefreshAt = Date.now();
      this.logger.info({ bucketCount }, 'Refreshed signal analytics buckets');
    }

    this.bookService.ensureRealtime(tokenIds);
    this.lastRunAt = new Date().toISOString();
    await this.healthService.collectRuntimeStatus({
      wsConnected: this.bookService.getStatus().wsConnected,
      cachedBooks: this.bookService.getStatus().cachedBooks,
      lastScannerRunAt: this.lastRunAt,
    });

    if (
      diagnostics &&
      (!this.lastDiagnosticsPersistAt ||
        Date.now() - this.lastDiagnosticsPersistAt >= this.config.diagnostics.persistIntervalMs)
    ) {
      await this.persistence.saveDiagnosticsRun(diagnostics.snapshot());
      this.lastDiagnosticsPersistAt = Date.now();
      this.logger.info({ scannedAt: this.lastRunAt }, 'Persisted diagnostics snapshot');
    }
  }

  public async shutdown(): Promise<void> {
    this.bookService.stop();
    await this.persistence.disconnect();
  }
}
