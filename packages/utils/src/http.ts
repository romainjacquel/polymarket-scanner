export interface FetchJsonOptions extends Omit<RequestInit, 'signal'> {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  signal?: AbortSignal;
}

export class HttpError extends Error {
  public readonly status: number;

  public readonly body: string;

  public constructor(status: number, body: string) {
    super(`HTTP ${status}: ${body}`);
    this.status = status;
    this.body = body;
  }
}

export class SimpleCircuitBreaker {
  private failures = 0;

  private openedAt: number | undefined;

  public constructor(
    private readonly threshold: number,
    private readonly cooldownMs: number,
  ) {}

  public canRequest(referenceMs = Date.now()): boolean {
    if (this.openedAt === undefined) {
      return true;
    }

    if (referenceMs - this.openedAt >= this.cooldownMs) {
      this.failures = 0;
      this.openedAt = undefined;
      return true;
    }

    return false;
  }

  public markSuccess(): void {
    this.failures = 0;
    this.openedAt = undefined;
  }

  public markFailure(referenceMs = Date.now()): void {
    this.failures += 1;

    if (this.failures >= this.threshold) {
      this.openedAt = referenceMs;
    }
  }
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions = {}): Promise<T> {
  const { timeoutMs = 5_000, retries = 2, retryDelayMs = 500, signal, ...requestInit } = options;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const abortListener = () => controller.abort();
    signal?.addEventListener('abort', abortListener, { once: true });

    try {
      const response = await fetch(url, {
        ...requestInit,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new HttpError(response.status, await response.text());
      }

      return (await response.json()) as T;
    } catch (error) {
      if (attempt >= retries) {
        throw error;
      }

      await new Promise((resolve) => {
        setTimeout(resolve, retryDelayMs * (attempt + 1));
      });
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortListener);
    }
  }

  throw new Error('Unreachable fetch retry state');
}
