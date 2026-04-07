import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const defaultDatabaseUrl = 'postgresql://postgres:postgres@postgres:5432/polymarket_arb?schema=public';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/seed.ts',
  },
  datasource: {
    // `prisma generate` only needs a syntactically valid datasource URL during image builds.
    url: process.env.DATABASE_URL ?? defaultDatabaseUrl,
  },
});
