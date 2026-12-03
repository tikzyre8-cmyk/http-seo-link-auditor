import type { AuditInput, StartUrlEntry, ValidatedAuditOptions } from '../core/types.js';

export class InputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputValidationError';
  }
}

function parseOptionalInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new InputValidationError(
      `Invalid "${field}": expected an integer between ${min} and ${max}. Received: ${JSON.stringify(value)}.`,
    );
  }
  return value;
}

function extractUrlString(entry: StartUrlEntry, idx: number): string {
  if (typeof entry === 'string') {
    return entry.trim();
  }
  if (entry && typeof entry === 'object' && typeof entry.url === 'string') {
    return entry.url.trim();
  }
  throw new InputValidationError(
    `Invalid "startUrls[${idx}]": expected a URL string or {"url": "https://..."} object.`,
  );
}

export function normalizeHttpUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new InputValidationError(
      `Invalid URL "${rawUrl}": provide a full HTTP or HTTPS URL such as "https://example.com".`,
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new InputValidationError(
      `Unsupported URL protocol "${parsed.protocol}" in "${rawUrl}": only http:// and https:// are supported.`,
    );
  }

  parsed.hash = '';
  return parsed.toString();
}

/**
 * Validates and normalizes Actor input with clear, actionable fix hints on malformed values.
 */
export function validateInput(raw: AuditInput | null | undefined): ValidatedAuditOptions {
  if (raw !== undefined && raw !== null && typeof raw !== 'object') {
    throw new InputValidationError(
      'Invalid input: expected a JSON object, e.g. {"startUrls": ["https://example.com"], "maxPages": 20}.',
    );
  }

  const input = raw ?? {};
  const startUrls: string[] = [];
  const seen = new Set<string>();

  if (input.startUrls !== undefined) {
    if (!Array.isArray(input.startUrls)) {
      throw new InputValidationError(
        'Invalid "startUrls": expected an array of HTTP/HTTPS URLs, e.g. ["https://example.com"].',
      );
    }

    input.startUrls.forEach((entry, idx) => {
      const rawUrl = extractUrlString(entry, idx);
      if (!rawUrl) return;
      const normalized = normalizeHttpUrl(rawUrl);
      if (!seen.has(normalized)) {
        seen.add(normalized);
        startUrls.push(normalized);
      }
    });
  }

  const maxPages = parseOptionalInt(input.maxPages, 'maxPages', 1, 5000) ?? 20;
  const maxDepth = parseOptionalInt(input.maxDepth, 'maxDepth', 0, 5) ?? 1;
  const checkExternalLinks = input.checkExternalLinks === undefined ? true : Boolean(input.checkExternalLinks);
  const checkFragmentTargets = input.checkFragmentTargets === undefined ? true : Boolean(input.checkFragmentTargets);
  const respectRobotsTxt = input.respectRobotsTxt === undefined ? true : Boolean(input.respectRobotsTxt);
  const includeLinkDetails = input.includeLinkDetails === undefined ? true : Boolean(input.includeLinkDetails);
  const maxLinksPerPage = parseOptionalInt(input.maxLinksPerPage, 'maxLinksPerPage', 10, 1000) ?? 100;
  const concurrency = parseOptionalInt(input.concurrency, 'concurrency', 1, 20) ?? 8;
  const timeoutMs = parseOptionalInt(input.timeoutMs, 'timeoutMs', 2000, 30000) ?? 12000;

  return {
    startUrls,
    maxPages,
    maxDepth,
    checkExternalLinks,
    checkFragmentTargets,
    respectRobotsTxt,
    includeLinkDetails,
    maxLinksPerPage,
    concurrency,
    timeoutMs,
  };
}
