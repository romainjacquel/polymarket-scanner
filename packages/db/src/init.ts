import 'dotenv/config';

import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

import { Client } from 'pg';

const databaseUrl = process.env.DATABASE_URL ?? (() => {
  throw new Error('DATABASE_URL is required to initialize the database');
})();

const maxAttempts = Number.parseInt(process.env.DB_INIT_MAX_ATTEMPTS ?? '30', 10);
const retryDelayMs = Number.parseInt(process.env.DB_INIT_RETRY_DELAY_MS ?? '2000', 10);
const shouldSeed = ['1', 'true', 'yes'].includes((process.env.DB_SEED_ON_INIT ?? 'false').toLowerCase());

async function waitForDatabase(): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const client = new Client({
      connectionString: databaseUrl,
    });

    try {
      await client.connect();
      await client.query('SELECT 1');
      await client.end();
      console.info(`[db:init] PostgreSQL is reachable after ${attempt} attempt(s).`);
      return;
    } catch (error) {
      await client.end().catch(() => undefined);

      if (attempt === maxAttempts) {
        throw error;
      }

      console.warn(`[db:init] PostgreSQL not ready yet (attempt ${attempt}/${maxAttempts}). Retrying in ${retryDelayMs}ms.`);
      await sleep(retryDelayMs);
    }
  }
}

async function runPnpmScript(scriptName: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('pnpm', [scriptName], {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: process.env,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`[db:init] Command "pnpm ${scriptName}" failed with exit code ${code ?? 'unknown'}.`));
    });
  });
}

async function main(): Promise<void> {
  console.info('[db:init] Waiting for PostgreSQL...');
  await waitForDatabase();

  console.info('[db:init] Applying Prisma migrations...');
  await runPnpmScript('db:migrate');

  if (shouldSeed) {
    console.info('[db:init] Seeding database...');
    await runPnpmScript('db:seed');
  } else {
    console.info('[db:init] Seed skipped.');
  }

  console.info('[db:init] Database initialization completed successfully.');
}

main().catch((error) => {
  console.error('[db:init] Database initialization failed.', error);
  process.exitCode = 1;
});
