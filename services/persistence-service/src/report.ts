import { PersistenceService } from './index';

async function main(): Promise<void> {
  const persistence = new PersistenceService();

  try {
    const buckets = await persistence.listSignalAnalytics(10);

    console.log('Top signal analytics buckets');
    console.table(
      buckets.map((bucket) => ({
        bucketKey: bucket.bucketKey,
        sampleCount: bucket.sampleCount,
        conversionScore: bucket.conversionScore,
        falsePositiveRate: bucket.falsePositiveRate,
        avgExpectedProfitUsd: bucket.avgExpectedProfitUsd,
        avgObservedLifetimeMs: bucket.avgObservedLifetimeMs,
      })),
    );
  } finally {
    await persistence.disconnect();
  }
}

void main();
