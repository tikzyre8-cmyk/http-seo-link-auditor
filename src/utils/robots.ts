export interface RobotsRule {
  allow: boolean;
  prefix: string;
}

export interface SiteMetadata {
  origin: string;
  hasRobotsTxt: boolean;
  robotsRules: RobotsRule[];
  sitemaps: string[];
  hasLlmsTxt: boolean;
}

/**
 * Parses User-agent: * rules and Sitemap directives from a robots.txt payload.
 */
export function parseRobotsTxt(content: string): { rules: RobotsRule[]; sitemaps: string[] } {
  const rules: RobotsRule[] = [];
  const sitemaps: string[] = [];

  let inWildcardAgent = false;
  let sawDirectiveInBlock = false;

  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      sawDirectiveInBlock = false;
      continue;
    }

    const colonIndex = line.indexOf(':');
    if (colonIndex === -1) continue;

    const field = line.slice(0, colonIndex).trim().toLowerCase();
    const value = line.slice(colonIndex + 1).trim();

    if (field === 'sitemap' && value) {
      sitemaps.push(value);
      continue;
    }

    if (field === 'user-agent') {
      if (sawDirectiveInBlock) {
        inWildcardAgent = false;
        sawDirectiveInBlock = false;
      }
      if (value === '*') {
        inWildcardAgent = true;
      }
      continue;
    }

    if (inWildcardAgent && (field === 'disallow' || field === 'allow')) {
      sawDirectiveInBlock = true;
      if (value) {
        rules.push({
          allow: field === 'allow',
          prefix: value,
        });
      }
    }
  }

  return { rules, sitemaps };
}

/**
 * Evaluates a URL path against parsed User-agent: * robots.txt rules using longest-match precedence.
 */
export function isPathAllowedByRobots(pathWithQuery: string, rules: RobotsRule[]): boolean {
  if (rules.length === 0) return true;

  let bestMatchLength = -1;
  let bestAllow = true;

  for (const rule of rules) {
    const pattern = rule.prefix.replace(/\*+$/, '');
    if (!pattern) continue;

    if (pathWithQuery.startsWith(pattern)) {
      const matchLen = pattern.length;
      if (matchLen > bestMatchLength || (matchLen === bestMatchLength && rule.allow)) {
        bestMatchLength = matchLen;
        bestAllow = rule.allow;
      }
    }
  }

  return bestAllow;
}

async function safeFetchText(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<{ status: number; contentType: string; text: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'HTTP-SEO-Link-Auditor/1.0 (+https://apify.com)',
        Accept: 'text/plain, text/markdown, */*;q=0.5',
      },
      signal: controller.signal,
      redirect: 'follow',
    });
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const text = res.ok ? await res.text() : '';
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
    }
    return { status: res.status, contentType, text };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches site-level robots.txt and llms.txt metadata once per origin.
 */
export async function fetchSiteMetadata(
  origin: string,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<SiteMetadata> {
  const [robotsRes, llmsRes] = await Promise.all([
    safeFetchText(`${origin}/robots.txt`, Math.min(timeoutMs, 8000), fetchImpl),
    safeFetchText(`${origin}/llms.txt`, Math.min(timeoutMs, 8000), fetchImpl),
  ]);

  const hasRobotsTxt = Boolean(
    robotsRes &&
    robotsRes.status === 200 &&
    !robotsRes.contentType.includes('text/html') &&
    robotsRes.text.trim().length > 0,
  );
  const parsedRobots = hasRobotsTxt && robotsRes ? parseRobotsTxt(robotsRes.text) : { rules: [], sitemaps: [] };

  const hasLlmsTxt = Boolean(
    llmsRes &&
    llmsRes.status === 200 &&
    !llmsRes.contentType.includes('text/html') &&
    llmsRes.text.trim().length > 0,
  );

  return {
    origin,
    hasRobotsTxt,
    robotsRules: parsedRobots.rules,
    sitemaps: parsedRobots.sitemaps,
    hasLlmsTxt,
  };
}
