import type { HttpTraceResult, LinkCheckResult, RedirectHop } from '../core/types.js';

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent': 'HTTP-SEO-Link-Auditor/1.0 (+https://apify.com)',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 10;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 408 || (status >= 500 && status <= 599);
}

async function fetchSingleHop(
  url: string,
  method: 'GET' | 'HEAD',
  timeoutMs: number,
  maxRetries: number,
  fetchImpl: typeof fetch,
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        method,
        headers: DEFAULT_HEADERS,
        signal: controller.signal,
        redirect: 'manual',
      });

      if (!isRetryableStatus(response.status) || attempt === maxRetries) {
        return response;
      }

      // Drain body before retrying to avoid connection leaks in Node undici.
      await response.body?.cancel().catch(() => {});

      const retryAfterSec = Number(response.headers.get('retry-after'));
      const baseDelay = Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? Math.min(retryAfterSec * 1000, 5000)
        : 300 * 2 ** attempt;
      const jitter = Math.floor(Math.random() * 150);
      await sleep(baseDelay + jitter);
    } catch (error) {
      lastError = error;
      const isAbort = error instanceof Error && error.name === 'AbortError';
      if (isAbort || attempt === maxRetries) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * 150);
      await sleep(300 * 2 ** attempt + jitter);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

/**
 * Fetches a page while manually tracing every redirect hop and detecting redirect loops.
 */
export async function fetchWithRedirectTrace(
  url: string,
  options: { timeoutMs?: number; maxRetries?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<HttpTraceResult> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const maxRetries = options.maxRetries ?? 2;

  const startedAt = Date.now();
  const redirectChain: RedirectHop[] = [];
  const visited = new Set<string>([url]);
  let currentUrl = url;
  let hasRedirectLoop = false;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchSingleHop(currentUrl, 'GET', timeoutMs, maxRetries, fetchImpl);
    const location = response.headers.get('location');

    if (REDIRECT_STATUSES.has(response.status) && location) {
      redirectChain.push({ url: currentUrl, statusCode: response.status });
      await response.body?.cancel().catch(() => {});

      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).toString();
      } catch {
        return {
          requestedUrl: url,
          finalUrl: currentUrl,
          statusCode: response.status,
          redirectHops: redirectChain.length,
          redirectChain,
          hasRedirectLoop: false,
          responseTimeMs: Date.now() - startedAt,
          contentType: response.headers.get('content-type'),
          contentLengthBytes: null,
          xRobotsTag: response.headers.get('x-robots-tag'),
          bodyText: '',
        };
      }

      if (visited.has(nextUrl) || hop === MAX_REDIRECTS) {
        hasRedirectLoop = visited.has(nextUrl);
        return {
          requestedUrl: url,
          finalUrl: nextUrl,
          statusCode: response.status,
          redirectHops: redirectChain.length,
          redirectChain,
          hasRedirectLoop,
          responseTimeMs: Date.now() - startedAt,
          contentType: response.headers.get('content-type'),
          contentLengthBytes: null,
          xRobotsTag: response.headers.get('x-robots-tag'),
          bodyText: '',
        };
      }

      visited.add(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    const contentType = response.headers.get('content-type');
    const isTextLike = !contentType || /html|xml|text|json|javascript/i.test(contentType);
    const bodyText = isTextLike ? await response.text() : '';
    if (!isTextLike) {
      await response.body?.cancel().catch(() => {});
    }

    const headerLen = response.headers.get('content-length');
    const parsedLen = headerLen ? Number.parseInt(headerLen, 10) : NaN;
    const contentLengthBytes = Number.isFinite(parsedLen)
      ? parsedLen
      : bodyText
        ? new TextEncoder().encode(bodyText).byteLength
        : null;

    return {
      requestedUrl: url,
      finalUrl: currentUrl,
      statusCode: response.status,
      redirectHops: redirectChain.length,
      redirectChain,
      hasRedirectLoop: false,
      responseTimeMs: Date.now() - startedAt,
      contentType,
      contentLengthBytes,
      xRobotsTag: response.headers.get('x-robots-tag'),
      bodyText,
    };
  }

  return {
    requestedUrl: url,
    finalUrl: currentUrl,
    statusCode: 0,
    redirectHops: redirectChain.length,
    redirectChain,
    hasRedirectLoop: true,
    responseTimeMs: Date.now() - startedAt,
    contentType: null,
    contentLengthBytes: null,
    xRobotsTag: null,
    bodyText: '',
  };
}

const HEAD_FALLBACK_STATUSES = new Set([400, 403, 405, 501]);

/**
 * Checks a link URL using lightweight HEAD first, falling back to GET if HEAD is blocked/unsupported.
 */
export async function checkLinkStatus(
  url: string,
  options: { timeoutMs?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<LinkCheckResult> {
  const timeoutMs = options.timeoutMs ?? 8000;

  async function runTrace(method: 'HEAD' | 'GET'): Promise<{
    finalUrl: string;
    statusCode: number;
    redirectHops: number;
    hasLoop: boolean;
  }> {
    let currentUrl = url;
    const visited = new Set<string>([url]);
    let hops = 0;

    for (let i = 0; i <= MAX_REDIRECTS; i++) {
      const response = await fetchSingleHop(currentUrl, method, timeoutMs, 1, fetchImpl);
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});

      if (REDIRECT_STATUSES.has(response.status) && location) {
        hops++;
        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return { finalUrl: currentUrl, statusCode: response.status, redirectHops: hops, hasLoop: false };
        }
        if (visited.has(nextUrl) || i === MAX_REDIRECTS) {
          return { finalUrl: nextUrl, statusCode: response.status, redirectHops: hops, hasLoop: visited.has(nextUrl) };
        }
        visited.add(nextUrl);
        currentUrl = nextUrl;
        continue;
      }

      return { finalUrl: currentUrl, statusCode: response.status, redirectHops: hops, hasLoop: false };
    }

    return { finalUrl: currentUrl, statusCode: 0, redirectHops: hops, hasLoop: true };
  }

  try {
    let result = await runTrace('HEAD');
    if (HEAD_FALLBACK_STATUSES.has(result.statusCode)) {
      result = await runTrace('GET');
    }

    const isBroken = result.hasLoop || result.statusCode === 0 || result.statusCode >= 400;
    return {
      url,
      finalUrl: result.finalUrl,
      statusCode: result.statusCode,
      redirectHops: result.redirectHops,
      isBroken,
      isRedirect: result.redirectHops > 0,
      error: result.hasLoop ? 'Redirect loop detected' : null,
    };
  } catch (error) {
    return {
      url,
      finalUrl: url,
      statusCode: 0,
      redirectHops: 0,
      isBroken: true,
      isRedirect: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
