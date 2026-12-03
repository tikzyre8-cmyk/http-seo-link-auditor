import type {
  AuditIssue,
  AuditRunError,
  AuditRunResult,
  BrokenFragmentDetail,
  CanonicalStatus,
  CheckedLinkDetail,
  HttpTraceResult,
  LinkCheckResult,
  PageAuditResult,
  ValidatedAuditOptions,
} from './types.js';
import { parseHtmlForAudit, type ExtractedLink, type ParsedHtmlAudit } from '../utils/html.js';
import { checkLinkStatus, fetchWithRedirectTrace } from '../utils/http.js';
import { fetchSiteMetadata, isPathAllowedByRobots, type SiteMetadata } from '../utils/robots.js';
import { normalizeHttpUrl } from '../utils/validate.js';

interface CrawledPageRaw {
  requestedUrl: string;
  depth: number;
  trace: Omit<HttpTraceResult, 'bodyText'>;
  parsed: ParsedHtmlAudit | null;
  siteMeta: SiteMetadata;
  robotsDisallowsPage: boolean;
}

function createSemaphore(limit: number) {
  let active = 0;
  const waiting: Array<() => void> = [];

  return async function withSemaphore<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= limit) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    active++;
    try {
      return await fn();
    } finally {
      active--;
      const next = waiting.shift();
      if (next) next();
    }
  };
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const workerCount = Math.min(concurrency, items.length);
  const runners = Array.from({ length: workerCount }, async () => {
    while (index < items.length) {
      const current = items[index++];
      await worker(current);
    }
  });
  await Promise.all(runners);
}

function evaluateCanonicalStatus(canonicalUrl: string | null, finalUrl: string): CanonicalStatus {
  if (!canonicalUrl) return 'missing';
  try {
    const c = new URL(canonicalUrl);
    c.hash = '';
    const f = new URL(finalUrl);
    f.hash = '';
    return c.toString() === f.toString() ? 'match' : 'mismatch';
  } catch {
    return 'invalid';
  }
}

function containsNoindex(directive: string | null): boolean {
  return Boolean(directive && /\bnoindex\b/i.test(directive));
}

function computeSeoIssuesAndScore(params: {
  statusCode: number;
  redirectHops: number;
  hasRedirectLoop: boolean;
  responseTimeMs: number;
  isHtml: boolean;
  parsed: ParsedHtmlAudit | null;
  canonicalStatus: CanonicalStatus;
  isIndexable: boolean;
  robotsDisallowsPage: boolean;
  brokenLinksCount: number;
  redirectingLinksCount: number;
  brokenFragmentLinksCount: number;
}): { issues: AuditIssue[]; seoScore: number } {
  const issues: AuditIssue[] = [];
  let score = 100;

  if (params.hasRedirectLoop) {
    issues.push({ severity: 'critical', code: 'REDIRECT_LOOP', message: 'Page URL ends in a redirect loop.' });
    score -= 40;
  } else if (params.statusCode === 0 || params.statusCode >= 400) {
    issues.push({
      severity: 'critical',
      code: 'HTTP_ERROR_STATUS',
      message: `Page returned HTTP status ${params.statusCode || 'network error'}.`,
    });
    score -= 40;
  }

  if (params.redirectHops >= 2) {
    issues.push({
      severity: 'warning',
      code: 'MULTI_HOP_REDIRECT',
      message: `Page required ${params.redirectHops} redirect hops before reaching final URL.`,
    });
    score -= 10;
  } else if (params.redirectHops === 1) {
    issues.push({
      severity: 'info',
      code: 'SINGLE_REDIRECT',
      message: 'URL redirects once before reaching its final destination.',
    });
    score -= 3;
  }

  if (params.responseTimeMs > 2000) {
    issues.push({
      severity: 'warning',
      code: 'SLOW_RESPONSE',
      message: `Response took ${params.responseTimeMs} ms (> 2000 ms).`,
    });
    score -= 5;
  }

  if (params.robotsDisallowsPage) {
    issues.push({
      severity: 'info',
      code: 'DISALLOWED_BY_ROBOTS',
      message: 'Page path is disallowed for User-agent: * in robots.txt.',
    });
  }

  if (params.isHtml && params.parsed) {
    const { parsed } = params;

    if (!parsed.title) {
      issues.push({ severity: 'critical', code: 'MISSING_TITLE', message: 'Missing <title> tag.' });
      score -= 15;
    } else if (parsed.title.length < 10 || parsed.title.length > 65) {
      issues.push({
        severity: 'warning',
        code: 'TITLE_LENGTH_SUBOPTIMAL',
        message: `Title length is ${parsed.title.length} chars (recommended: 10–65).`,
      });
      score -= 4;
    }

    if (!parsed.metaDescription) {
      issues.push({ severity: 'warning', code: 'MISSING_META_DESCRIPTION', message: 'Missing meta description.' });
      score -= 10;
    } else if (parsed.metaDescription.length < 50 || parsed.metaDescription.length > 165) {
      issues.push({
        severity: 'info',
        code: 'META_DESCRIPTION_LENGTH_SUBOPTIMAL',
        message: `Meta description is ${parsed.metaDescription.length} chars (recommended: 50–165).`,
      });
      score -= 3;
    }

    if (parsed.h1Texts.length === 0) {
      issues.push({ severity: 'warning', code: 'MISSING_H1', message: 'Missing <h1> heading.' });
      score -= 10;
    } else if (parsed.h1Texts.length > 1) {
      issues.push({
        severity: 'info',
        code: 'MULTIPLE_H1',
        message: `Found ${parsed.h1Texts.length} <h1> headings (recommended: 1).`,
      });
      score -= 4;
    }

    if (params.canonicalStatus === 'missing') {
      issues.push({ severity: 'info', code: 'MISSING_CANONICAL', message: 'Missing <link rel="canonical"> tag.' });
      score -= 5;
    } else if (params.canonicalStatus === 'mismatch') {
      issues.push({
        severity: 'warning',
        code: 'CANONICAL_MISMATCH',
        message: `Canonical URL (${parsed.canonicalUrl}) differs from final URL.`,
      });
      score -= 8;
    } else if (params.canonicalStatus === 'invalid') {
      issues.push({ severity: 'warning', code: 'INVALID_CANONICAL', message: 'Canonical link href is malformed.' });
      score -= 10;
    }

    if (!params.isIndexable && params.statusCode === 200) {
      issues.push({
        severity: 'info',
        code: 'NON_INDEXABLE',
        message: 'Page has noindex directive or is blocked by robots.txt.',
      });
      score -= 10;
    }

    if (parsed.imagesMissingAlt > 0) {
      issues.push({
        severity: 'warning',
        code: 'IMAGES_MISSING_ALT',
        message: `${parsed.imagesMissingAlt} of ${parsed.imagesTotal} image(s) lack an alt attribute.`,
      });
      score -= Math.min(6, parsed.imagesMissingAlt * 2);
    }

    if (parsed.hasInvalidJsonLd) {
      issues.push({ severity: 'warning', code: 'INVALID_JSON_LD', message: 'Malformed JSON-LD structured data block.' });
      score -= 5;
    }

    if (!parsed.lang) {
      issues.push({ severity: 'info', code: 'MISSING_HTML_LANG', message: 'Missing lang attribute on <html> element.' });
      score -= 3;
    }

    if (!parsed.ogTitle || !parsed.ogImage) {
      issues.push({
        severity: 'info',
        code: 'INCOMPLETE_OPENGRAPH',
        message: 'Missing og:title or og:image OpenGraph metadata.',
      });
      score -= 3;
    }

    if (params.brokenLinksCount > 0) {
      issues.push({
        severity: 'critical',
        code: 'BROKEN_LINKS',
        message: `Found ${params.brokenLinksCount} broken outgoing link(s).`,
      });
      score -= Math.min(25, params.brokenLinksCount * 5);
    }

    if (params.brokenFragmentLinksCount > 0) {
      issues.push({
        severity: 'warning',
        code: 'BROKEN_FRAGMENT_LINKS',
        message: `Found ${params.brokenFragmentLinksCount} link(s) pointing to missing #fragment anchor IDs.`,
      });
      score -= Math.min(10, params.brokenFragmentLinksCount * 3);
    }

    if (params.redirectingLinksCount > 0) {
      issues.push({
        severity: 'info',
        code: 'REDIRECTING_LINKS',
        message: `Found ${params.redirectingLinksCount} outgoing link(s) that redirect.`,
      });
      score -= Math.min(6, params.redirectingLinksCount);
    }
  }

  return {
    issues,
    seoScore: Math.max(0, Math.min(100, score)),
  };
}

/**
 * Runs a full HTTP-first technical SEO, broken link, #fragment, and redirect chain audit.
 */
export async function auditSite(
  options: ValidatedAuditOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<AuditRunResult> {
  const siteMetaCache = new Map<string, Promise<SiteMetadata>>();
  const linkCheckCache = new Map<string, Promise<LinkCheckResult>>();
  const fragmentTargetCache = new Map<string, Promise<Set<string> | null>>();
  const withLinkSlot = createSemaphore(options.concurrency);
  const errors: AuditRunError[] = [];

  const getSiteMeta = (url: string): Promise<SiteMetadata> => {
    const origin = new URL(url).origin;
    let cached = siteMetaCache.get(origin);
    if (!cached) {
      cached = fetchSiteMetadata(origin, options.timeoutMs, fetchImpl);
      siteMetaCache.set(origin, cached);
    }
    return cached;
  };

  const getLinkStatus = (url: string): Promise<LinkCheckResult> => {
    let cached = linkCheckCache.get(url);
    if (!cached) {
      cached = withLinkSlot(() =>
        checkLinkStatus(url, { timeoutMs: Math.min(options.timeoutMs, 10000) }, fetchImpl),
      );
      linkCheckCache.set(url, cached);
    }
    return cached;
  };

  const getFragmentTargets = (url: string): Promise<Set<string> | null> => {
    let cached = fragmentTargetCache.get(url);
    if (!cached) {
      cached = withLinkSlot(async () => {
        try {
          const trace = await fetchWithRedirectTrace(url, { timeoutMs: options.timeoutMs, maxRetries: 1 }, fetchImpl);
          if (trace.statusCode >= 200 && trace.statusCode < 400 && (!trace.contentType || /html/i.test(trace.contentType))) {
            return parseHtmlForAudit(trace.bodyText, trace.finalUrl).fragmentTargets;
          }
          return null;
        } catch {
          return null;
        }
      });
      fragmentTargetCache.set(url, cached);
    }
    return cached;
  };

  // Phase 1: BFS crawl up to maxPages and maxDepth.
  const queued = new Set<string>();
  let frontier: Array<{ url: string; depth: number }> = [];
  for (const startUrl of options.startUrls) {
    if (!queued.has(startUrl)) {
      queued.add(startUrl);
      frontier.push({ url: startUrl, depth: 0 });
    }
  }

  const crawledPages: CrawledPageRaw[] = [];

  while (frontier.length > 0 && crawledPages.length < options.maxPages) {
    const remainingCapacity = options.maxPages - crawledPages.length;
    const currentBatch = frontier.slice(0, remainingCapacity);
    frontier = frontier.slice(remainingCapacity);

    const nextLevelCandidates: Array<{ url: string; depth: number }> = [];

    await runPool(currentBatch, options.concurrency, async (item) => {
      try {
        const [siteMeta, trace] = await Promise.all([
          getSiteMeta(item.url),
          fetchWithRedirectTrace(item.url, { timeoutMs: options.timeoutMs, maxRetries: 2 }, fetchImpl),
        ]);

        const finalParsedUrl = new URL(trace.finalUrl);
        const pathWithQuery = `${finalParsedUrl.pathname}${finalParsedUrl.search}`;
        const robotsDisallowsPage = siteMeta.hasRobotsTxt && !isPathAllowedByRobots(pathWithQuery, siteMeta.robotsRules);

        const isHtml = Boolean(
          trace.bodyText &&
          (!trace.contentType || /text\/html|application\/xhtml\+xml/i.test(trace.contentType)),
        );

        const parsed = isHtml ? parseHtmlForAudit(trace.bodyText, trace.finalUrl) : null;

        if (parsed) {
          const resolvedTargets = Promise.resolve(parsed.fragmentTargets);
          fragmentTargetCache.set(normalizeHttpUrl(item.url), resolvedTargets);
          fragmentTargetCache.set(normalizeHttpUrl(trace.finalUrl), resolvedTargets);
        }

        // Discard raw HTML text immediately to keep RAM low.
        const { bodyText: _discarded, ...traceWithoutBody } = trace;

        crawledPages.push({
          requestedUrl: item.url,
          depth: item.depth,
          trace: traceWithoutBody,
          parsed,
          siteMeta,
          robotsDisallowsPage,
        });

        if (parsed && item.depth < options.maxDepth) {
          const pageOrigin = finalParsedUrl.origin;
          for (const link of parsed.links) {
            let linkOrigin: string;
            let linkPathWithQuery: string;
            try {
              const u = new URL(link.targetUrl);
              linkOrigin = u.origin;
              linkPathWithQuery = `${u.pathname}${u.search}`;
            } catch {
              continue;
            }

            if (linkOrigin !== pageOrigin) continue;
            if (options.respectRobotsTxt && siteMeta.hasRobotsTxt && !isPathAllowedByRobots(linkPathWithQuery, siteMeta.robotsRules)) {
              continue;
            }

            if (!queued.has(link.targetUrl)) {
              queued.add(link.targetUrl);
              nextLevelCandidates.push({ url: link.targetUrl, depth: item.depth + 1 });
            }
          }
        }
      } catch (error) {
        errors.push({
          url: item.url,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    });

    if (nextLevelCandidates.length > 0 && crawledPages.length < options.maxPages) {
      frontier.push(...nextLevelCandidates);
    }
  }

  // Phase 2: Deduplicated link status and #fragment verification across all crawled pages.
  const results: PageAuditResult[] = new Array(crawledPages.length);

  await runPool(
    crawledPages.map((page, idx) => ({ page, idx })),
    options.concurrency,
    async ({ page, idx }) => {
      const { trace, parsed, siteMeta, robotsDisallowsPage, requestedUrl, depth } = page;
      const auditedAt = new Date().toISOString();

      let internalLinksCount = 0;
      let externalLinksCount = 0;
      const brokenLinks: CheckedLinkDetail[] = [];
      const redirectingLinks: CheckedLinkDetail[] = [];
      const brokenFragmentLinks: BrokenFragmentDetail[] = [];

      if (parsed) {
        const uniqueUrlsToCheck = new Map<string, ExtractedLink>();
        const fragmentLinksToCheck: ExtractedLink[] = [];

        for (const link of parsed.links) {
          if (link.isExternal) externalLinksCount++;
          else internalLinksCount++;

          if (link.fragment && !link.isExternal && options.checkFragmentTargets) {
            fragmentLinksToCheck.push(link);
          }

          if (!options.checkExternalLinks && link.isExternal) continue;

          if (!uniqueUrlsToCheck.has(link.targetUrl) && uniqueUrlsToCheck.size < options.maxLinksPerPage) {
            uniqueUrlsToCheck.set(link.targetUrl, link);
          }
        }

        const linkResults = await Promise.all(
          [...uniqueUrlsToCheck.entries()].map(async ([targetUrl, linkMeta]) => {
            const status = await getLinkStatus(targetUrl);
            return { linkMeta, status };
          }),
        );

        const brokenUrlSet = new Set<string>();
        for (const { linkMeta, status } of linkResults) {
          if (status.isBroken) {
            brokenUrlSet.add(linkMeta.targetUrl);
            brokenLinks.push({
              url: linkMeta.targetUrl,
              finalUrl: status.finalUrl,
              statusCode: status.statusCode,
              redirectHops: status.redirectHops,
              anchorText: linkMeta.anchorText,
              isExternal: linkMeta.isExternal,
              error: status.error,
            });
          } else if (status.isRedirect) {
            redirectingLinks.push({
              url: linkMeta.targetUrl,
              finalUrl: status.finalUrl,
              statusCode: status.statusCode,
              redirectHops: status.redirectHops,
              anchorText: linkMeta.anchorText,
              isExternal: linkMeta.isExternal,
              error: status.error,
            });
          }
        }

        if (options.checkFragmentTargets && fragmentLinksToCheck.length > 0) {
          const seenFragKeys = new Set<string>();
          await Promise.all(
            fragmentLinksToCheck.slice(0, options.maxLinksPerPage).map(async (link) => {
              if (!link.fragment || link.fragment.toLowerCase() === 'top') return;
              if (brokenUrlSet.has(link.targetUrl)) return;

              const fragKey = `${link.targetUrl}#${link.fragment}`;
              if (seenFragKeys.has(fragKey)) return;
              seenFragKeys.add(fragKey);

              const targets = await getFragmentTargets(link.targetUrl);
              if (targets && !targets.has(link.fragment)) {
                brokenFragmentLinks.push({
                  href: link.rawHref,
                  targetUrl: link.targetUrl,
                  fragment: link.fragment,
                  anchorText: link.anchorText,
                });
              }
            }),
          );
        }
      }

      const canonicalStatus = parsed
        ? evaluateCanonicalStatus(parsed.canonicalUrl, trace.finalUrl)
        : 'missing';

      const isIndexable =
        trace.statusCode === 200 &&
        !robotsDisallowsPage &&
        !containsNoindex(parsed?.metaRobots ?? null) &&
        !containsNoindex(trace.xRobotsTag);

      const isHtml = Boolean(parsed);
      const { issues, seoScore } = computeSeoIssuesAndScore({
        statusCode: trace.statusCode,
        redirectHops: trace.redirectHops,
        hasRedirectLoop: trace.hasRedirectLoop,
        responseTimeMs: trace.responseTimeMs,
        isHtml,
        parsed,
        canonicalStatus,
        isIndexable,
        robotsDisallowsPage,
        brokenLinksCount: brokenLinks.length,
        redirectingLinksCount: redirectingLinks.length,
        brokenFragmentLinksCount: brokenFragmentLinks.length,
      });

      results[idx] = {
        url: requestedUrl,
        finalUrl: trace.finalUrl,
        statusCode: trace.statusCode,
        redirectHops: trace.redirectHops,
        redirectChain: trace.redirectChain,
        hasRedirectLoop: trace.hasRedirectLoop,
        responseTimeMs: trace.responseTimeMs,
        contentType: trace.contentType,
        contentLengthBytes: trace.contentLengthBytes,
        seoScore,
        title: parsed?.title ?? null,
        titleLength: parsed?.title?.length ?? 0,
        metaDescription: parsed?.metaDescription ?? null,
        metaDescriptionLength: parsed?.metaDescription?.length ?? 0,
        canonicalUrl: parsed?.canonicalUrl ?? null,
        canonicalStatus,
        metaRobots: parsed?.metaRobots ?? null,
        xRobotsTag: trace.xRobotsTag,
        isIndexable,
        lang: parsed?.lang ?? null,
        h1Count: parsed?.h1Texts.length ?? 0,
        h1Texts: parsed?.h1Texts ?? [],
        h2Count: parsed?.h2Count ?? 0,
        wordCount: parsed?.wordCount ?? 0,
        imagesTotal: parsed?.imagesTotal ?? 0,
        imagesMissingAlt: parsed?.imagesMissingAlt ?? 0,
        ogTitle: parsed?.ogTitle ?? null,
        ogDescription: parsed?.ogDescription ?? null,
        ogImage: parsed?.ogImage ?? null,
        twitterCard: parsed?.twitterCard ?? null,
        jsonLdTypes: parsed?.jsonLdTypes ?? [],
        hasInvalidJsonLd: parsed?.hasInvalidJsonLd ?? false,
        hasRobotsTxt: siteMeta.hasRobotsTxt,
        robotsDisallowsPage,
        hasLlmsTxt: siteMeta.hasLlmsTxt,
        internalLinksCount,
        externalLinksCount,
        brokenLinksCount: brokenLinks.length,
        redirectingLinksCount: redirectingLinks.length,
        brokenFragmentLinksCount: brokenFragmentLinks.length,
        brokenLinks: options.includeLinkDetails ? brokenLinks : [],
        redirectingLinks: options.includeLinkDetails ? redirectingLinks : [],
        brokenFragmentLinks: options.includeLinkDetails ? brokenFragmentLinks : [],
        issuesCount: issues.length,
        criticalIssuesCount: issues.filter((i) => i.severity === 'critical').length,
        issues,
        depth,
        auditedAt,
      };
    },
  );

  const issueCounts = new Map<string, number>();
  let totalScore = 0;
  let pagesWithBrokenLinks = 0;
  let totalBrokenLinks = 0;
  let totalRedirectingLinks = 0;
  let totalBrokenFragments = 0;

  for (const page of results) {
    totalScore += page.seoScore;
    if (page.brokenLinksCount > 0) pagesWithBrokenLinks++;
    totalBrokenLinks += page.brokenLinksCount;
    totalRedirectingLinks += page.redirectingLinksCount;
    totalBrokenFragments += page.brokenFragmentLinksCount;
    for (const issue of page.issues) {
      issueCounts.set(issue.code, (issueCounts.get(issue.code) ?? 0) + 1);
    }
  }

  const topIssueCodes = [...issueCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([code, count]) => ({ code, count }));

  return {
    pages: results,
    errors,
    summary: {
      pagesAudited: results.length,
      pagesWithBrokenLinks,
      totalBrokenLinks,
      totalRedirectingLinks,
      totalBrokenFragments,
      averageSeoScore: results.length > 0 ? Math.round(totalScore / results.length) : 0,
      topIssueCodes,
    },
  };
}
