import { useEffect, useEffectEvent, useState } from 'react';

export function usePolling<T>(
  loader: () => Promise<T>,
  dependencies: readonly unknown[],
  intervalMs = 10_000,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dependencyKey = JSON.stringify(dependencies);
  const runLoad = useEffectEvent(async (isActive: () => boolean) => {
    try {
      const nextValue = await loader();

      if (!isActive()) {
        return;
      }

      setData(nextValue);
      setError(null);
    } catch (loadError) {
      if (!isActive()) {
        return;
      }

      setError(loadError instanceof Error ? loadError.message : 'Unknown error');
    } finally {
      if (isActive()) {
        setLoading(false);
      }
    }
  });

  useEffect(() => {
    let active = true;

    const run = async () => {
      if (!active) {
        return;
      }

      await runLoad(() => active);
    };

    void run();
    const timer = window.setInterval(() => {
      void run();
    }, intervalMs);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // `runLoad` is created with useEffectEvent and is intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dependencyKey, intervalMs]);

  return { data, loading, error };
}
