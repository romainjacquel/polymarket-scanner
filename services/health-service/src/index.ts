import { createLogger } from '@polymarket-scanner/logger';
import type { PersistenceService } from '@polymarket-scanner/persistence-service';
import type { HealthSnapshot } from '@polymarket-scanner/types';

export class HealthService {
  private readonly logger = createLogger({ service: 'health-service' });

  public constructor(private readonly persistence: PersistenceService) {}

  public async record(
    service: string,
    status: 'ok' | 'warn' | 'error',
    details: Record<string, unknown>,
  ): Promise<void> {
    this.logger.info({ service, status, details }, 'Recording health check');
    await this.persistence.recordHealthCheck(service, status, details);
  }

  public async collectRuntimeStatus(input: {
    wsConnected: boolean;
    cachedBooks: number;
    lastScannerRunAt?: string;
  }): Promise<HealthSnapshot[]> {
    const dbLatencyMs = await this.persistence.pingDatabase();

    await this.record('book-service', input.wsConnected ? 'ok' : 'warn', {
      wsConnected: input.wsConnected,
      cachedBooks: input.cachedBooks,
    });
    await this.record('database', dbLatencyMs < 250 ? 'ok' : 'warn', {
      latencyMs: dbLatencyMs,
    });
    await this.record('scanner-service', input.lastScannerRunAt ? 'ok' : 'warn', {
      lastRunAt: input.lastScannerRunAt,
    });

    return this.persistence.listLatestHealthChecks();
  }
}
