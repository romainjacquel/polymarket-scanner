import { createLogger } from '@polymarket-scanner/logger';
import { sleep } from '@polymarket-scanner/utils';

import { ScannerOrchestrator } from './index';

const logger = createLogger({ service: 'scanner-worker' });
const orchestrator = new ScannerOrchestrator();

let shuttingDown = false;

async function main(): Promise<void> {
  while (!shuttingDown) {
    try {
      await orchestrator.runOnce();
    } catch (error) {
      logger.error({ error }, 'Scanner run failed');
    }

    if (!shuttingDown) {
      await sleep(Number(process.env.SCANNER_INTERVAL_MS ?? 10_000));
    }
  }
}

async function shutdown(signal: string): Promise<void> {
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down scanner worker');
  await orchestrator.shutdown();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

void main();
