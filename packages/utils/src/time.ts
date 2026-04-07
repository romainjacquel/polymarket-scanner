export function nowMs(): number {
  return Date.now();
}

export function msSince(timestampMs: number, referenceMs = Date.now()): number {
  return Math.max(0, referenceMs - timestampMs);
}

export function isStale(timestampMs: number, maxAgeMs: number, referenceMs = Date.now()): boolean {
  return msSince(timestampMs, referenceMs) > maxAgeMs;
}

export async function sleep(durationMs: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}
