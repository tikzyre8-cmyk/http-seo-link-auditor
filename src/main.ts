import { Actor, log } from 'apify';
import { auditSite } from './core/auditor.js';
import type { AuditInput } from './core/types.js';
import { InputValidationError, validateInput } from './utils/validate.js';

const CHARGE_EVENT_NAME = 'page-audited';
const CHARGE_BATCH_SIZE = 10;

await Actor.init();

try {
  const rawInput = await Actor.getInput<AuditInput>();

  let options;
  try {
    options = validateInput(rawInput);
  } catch (error) {
    const message = error instanceof InputValidationError ? error.message : String(error);
    await Actor.fail(message);
    process.exit(1);
  }

  if (options.startUrls.length === 0) {
    log.warning(
      'No URLs were provided in "startUrls". Returning 0 audited pages. Provide at least one HTTP/HTTPS URL such as "https://example.com".',
    );
    await Actor.setValue('RUN_SUMMARY', {
      status: 'EMPTY_INPUT',
      pagesAudited: 0,
      errors: [],
      finishedAt: new Date().toISOString(),
    });
    await Actor.exit();
  }

  log.info('Starting HTTP Technical SEO & Link Audit', {
    startUrls: options.startUrls,
    maxPages: options.maxPages,
    maxDepth: options.maxDepth,
    checkExternalLinks: options.checkExternalLinks,
    checkFragmentTargets: options.checkFragmentTargets,
  });

  const result = await auditSite(options);

  for (const err of result.errors) {
    log.warning(`Page fetch failed (${err.url}): ${err.message}`);
  }

  if (result.pages.length === 0 && result.errors.length > 0) {
    const firstError = result.errors[0].message;
    await Actor.fail(
      `All ${result.errors.length} start URL(s) failed to audit. First error: ${firstError}`,
    );
    process.exit(1);
  }

  const pricingInfo = Actor.getChargingManager().getPricingInfo();
  let pushedCount = 0;
  let chargeLimitReached = false;

  for (let i = 0; i < result.pages.length; i += CHARGE_BATCH_SIZE) {
    const batch = result.pages.slice(i, i + CHARGE_BATCH_SIZE);
    const chargeResult = await Actor.pushData(batch, CHARGE_EVENT_NAME);

    if (pricingInfo.isPayPerEvent) {
      pushedCount += chargeResult.chargedCount;
      if (chargeResult.eventChargeLimitReached) {
        chargeLimitReached = true;
        log.info(
          `User spending limit reached after pushing ${pushedCount} audited pages. Stopping cleanly while preserving partial results.`,
        );
        break;
      }
    } else {
      pushedCount += batch.length;
    }
  }

  const summary = {
    status: chargeLimitReached ? 'CHARGE_LIMIT_REACHED' : 'SUCCEEDED',
    ...result.summary,
    pagesPushed: pushedCount,
    errors: result.errors,
    finishedAt: new Date().toISOString(),
  };

  await Actor.setValue('RUN_SUMMARY', summary);
  log.info('HTTP Technical SEO & Link Audit complete', {
    pagesAudited: result.summary.pagesAudited,
    pagesPushed: pushedCount,
    averageSeoScore: result.summary.averageSeoScore,
    totalBrokenLinks: result.summary.totalBrokenLinks,
    totalBrokenFragments: result.summary.totalBrokenFragments,
    errorCount: result.errors.length,
  });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  log.error(`Unexpected Actor error: ${message}`);
  await Actor.fail(message);
}

await Actor.exit();
