import { getConfig, getDiagnosticsConfig, getPublicConfig } from '@polymarket-scanner/config';
import { createLogger } from '@polymarket-scanner/logger';

import { PersistenceService } from '@polymarket-scanner/persistence-service';

import { buildApp } from './app';

const config = getConfig();
const logger = createLogger({ service: 'api-entrypoint' });
const repository = new PersistenceService();

async function main(): Promise<void> {
  const app = await buildApp({
    repository,
    publicConfig: getPublicConfig(config),
    diagnosticsConfig: getDiagnosticsConfig(config),
  });

  await app.listen({
    port: config.ports.api,
    host: '0.0.0.0',
  });

  logger.info({ port: config.ports.api }, 'API listening');
}

void main();
