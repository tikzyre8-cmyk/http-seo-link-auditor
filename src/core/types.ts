export type StartUrlEntry = string | { url: string };

export interface AuditInput {
  startUrls?: StartUrlEntry[];
  maxPages?: number;
  maxDepth?: number;
  checkExternalLinks?: boolean;
  checkFragmentTargets?: boolean;
  respectRobotsTxt?: boolean;
  includeLinkDetails?: boolean;
  maxLinksPerPage?: number;
  concurrency?: number;
  timeoutMs?: number;
}

export interface ValidatedAuditOptions {
  startUrls: string[];
  maxPages: number;
  maxDepth: number;
  checkExternalLinks: boolean;
  checkFragmentTargets: boolean;
  respectRobotsTxt: boolean;
  includeLinkDetails: boolean;
  maxLinksPerPage: number;
  concurrency: number;
  timeoutMs: number;
}

export interface RedirectHop {
  url: string;
  statusCode: number;
}

export interface HttpTraceResult {
  requestedUrl: string;
  finalUrl: string;
  statusCode: number;
  redirectHops: number;
  redirectChain: RedirectHop[];
  hasRedirectLoop: boolean;
  responseTimeMs: number;
  contentType: string | null;
  contentLengthBytes: number | null;
  xRobotsTag: string | null;
  bodyText: string;
}

export interface LinkCheckResult {
  url: string;
  finalUrl: string;
  statusCode: number;
  redirectHops: number;
  isBroken: boolean;
  isRedirect: boolean;
  error: string | null;
}

export interface CheckedLinkDetail {
  url: string;
  finalUrl: string;
  statusCode: number;
  redirectHops: number;
  anchorText: string | null;
  isExternal: boolean;
  error: string | null;
}

export interface BrokenFragmentDetail {
  href: string;
  targetUrl: string;
  fragment: string;
  anchorText: string | null;
}

export type IssueSeverity = 'critical' | 'warning' | 'info';

export interface AuditIssue {
  severity: IssueSeverity;
  code: string;
  message: string;
}

export type CanonicalStatus = 'match' | 'mismatch' | 'missing' | 'invalid';

export interface PageAuditResult {
  url: string;
  finalUrl: string;
  statusCode: number;
  redirectHops: number;
  redirectChain: RedirectHop[];
  hasRedirectLoop: boolean;
  responseTimeMs: number;
  contentType: string | null;
  contentLengthBytes: number | null;
  seoScore: number;
  title: string | null;
  titleLength: number;
  metaDescription: string | null;
  metaDescriptionLength: number;
  canonicalUrl: string | null;
  canonicalStatus: CanonicalStatus;
  metaRobots: string | null;
  xRobotsTag: string | null;
  isIndexable: boolean;
  lang: string | null;
  h1Count: number;
  h1Texts: string[];
  h2Count: number;
  wordCount: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  twitterCard: string | null;
  jsonLdTypes: string[];
  hasInvalidJsonLd: boolean;
  hasRobotsTxt: boolean;
  robotsDisallowsPage: boolean;
  hasLlmsTxt: boolean;
  internalLinksCount: number;
  externalLinksCount: number;
  brokenLinksCount: number;
  redirectingLinksCount: number;
  brokenFragmentLinksCount: number;
  brokenLinks: CheckedLinkDetail[];
  redirectingLinks: CheckedLinkDetail[];
  brokenFragmentLinks: BrokenFragmentDetail[];
  issuesCount: number;
  criticalIssuesCount: number;
  issues: AuditIssue[];
  depth: number;
  auditedAt: string;
}

export interface AuditRunError {
  url: string;
  message: string;
}

export interface AuditRunSummary {
  pagesAudited: number;
  pagesWithBrokenLinks: number;
  totalBrokenLinks: number;
  totalRedirectingLinks: number;
  totalBrokenFragments: number;
  averageSeoScore: number;
  topIssueCodes: Array<{ code: string; count: number }>;
}

export interface AuditRunResult {
  pages: PageAuditResult[];
  errors: AuditRunError[];
  summary: AuditRunSummary;
}
