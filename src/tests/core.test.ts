import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSite } from '../core/auditor.js';
import { decodeHtmlEntities, parseHtmlForAudit } from '../utils/html.js';
import { checkLinkStatus, fetchWithRedirectTrace } from '../utils/http.js';
import { isPathAllowedByRobots, parseRobotsTxt } from '../utils/robots.js';
import { InputValidationError, validateInput } from '../utils/validate.js';

test('validateInput parses string and object startUrls and rejects invalid inputs', () => {
  const valid = validateInput({
    startUrls: ['https://example.com', { url: 'https://example.com/docs#section' }, 'https://example.com/'],
    maxPages: 50,
    maxDepth: 2,
  });
  assert.deepEqual(valid.startUrls, ['https://example.com/', 'https://example.com/docs']);
  assert.equal(valid.maxPages, 50);
  assert.equal(valid.maxDepth, 2);

  assert.throws(() => validateInput({ startUrls: ['ftp://example.com'] }), InputValidationError);
  assert.throws(() => validateInput({ startUrls: ['not-a-url'] }), InputValidationError);
  assert.throws(() => validateInput({ maxPages: 0 }), InputValidationError);
  assert.throws(() => validateInput({ maxDepth: 9 }), InputValidationError);
});

test('parseHtmlForAudit extracts SEO metadata, JSON-LD, fragment IDs, missing alt, and links', () => {
  const html = `<!doctype html>
  <html lang="en">
    <head>
      <title>Acme &amp; Co — Technical SEO Guide</title>
      <meta name="description" content="Complete technical SEO checklist for engineering teams building fast web apps." />
      <meta name="robots" content="index, follow" />
      <meta property="og:title" content="Acme SEO Guide" />
      <meta property="og:image" content="https://acme.test/og.png" />
      <meta name="twitter:card" content="summary_large_image" />
      <link rel="canonical" href="/guide" />
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article"}</script>
      <script type="application/ld+json">{ invalid json </script>
    </head>
    <body>
      <h1 id="intro">Technical SEO Guide</h1>
      <h2>Checklist</h2>
      <p>Fast HTTP crawling saves budget and catches broken links early.</p>
      <img src="/a.png" alt="Diagram" />
      <img src="/b.png" />
      <a href="/pricing#enterprise">Enterprise Pricing</a>
      <a href="https://external.test/ref">External Ref</a>
      <a href="mailto:hello@acme.test">Email</a>
    </body>
  </html>`;

  const parsed = parseHtmlForAudit(html, 'https://acme.test/guide');
  assert.equal(parsed.title, 'Acme & Co — Technical SEO Guide');
  assert.equal(parsed.lang, 'en');
  assert.equal(parsed.canonicalUrl, 'https://acme.test/guide');
  assert.equal(parsed.h1Texts.length, 1);
  assert.equal(parsed.h2Count, 1);
  assert.equal(parsed.imagesTotal, 2);
  assert.equal(parsed.imagesMissingAlt, 1);
  assert.deepEqual(parsed.jsonLdTypes, ['Article']);
  assert.equal(parsed.hasInvalidJsonLd, true);
  assert.ok(parsed.fragmentTargets.has('intro'));
  assert.equal(parsed.links.length, 2);
  assert.equal(parsed.links[0].targetUrl, 'https://acme.test/pricing');
  assert.equal(parsed.links[0].fragment, 'enterprise');
  assert.equal(parsed.links[0].isExternal, false);
  assert.equal(parsed.links[1].isExternal, true);
  assert.equal(decodeHtmlEntities('Tom &amp; Jerry &#39;26'), "Tom & Jerry '26");
});

test('parseRobotsTxt and isPathAllowedByRobots apply longest-prefix Allow/Disallow precedence', () => {
  const txt = `
    User-agent: *
    Disallow: /admin
    Allow: /admin/public
    Sitemap: https://acme.test/sitemap.xml
  `;
  const parsed = parseRobotsTxt(txt);
  assert.deepEqual(parsed.sitemaps, ['https://acme.test/sitemap.xml']);
  assert.equal(isPathAllowedByRobots('/admin/users', parsed.rules), false);
  assert.equal(isPathAllowedByRobots('/admin/public/docs', parsed.rules), true);
  assert.equal(isPathAllowedByRobots('/blog', parsed.rules), true);
});

test('fetchWithRedirectTrace traces multi-hop redirects and detects redirect loops', async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url === 'https://acme.test/old') {
      return new Response(null, { status: 301, headers: { location: '/mid' } });
    }
    if (url === 'https://acme.test/mid') {
      return new Response(null, { status: 302, headers: { location: 'https://acme.test/new' } });
    }
    if (url === 'https://acme.test/new') {
      return new Response('<html><title>New Page</title></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    }
    if (url === 'https://acme.test/loop-a') {
      return new Response(null, { status: 302, headers: { location: 'https://acme.test/loop-b' } });
    }
    if (url === 'https://acme.test/loop-b') {
      return new Response(null, { status: 302, headers: { location: 'https://acme.test/loop-a' } });
    }
    return new Response('Not Found', { status: 404 });
  };

  const trace = await fetchWithRedirectTrace('https://acme.test/old', { timeoutMs: 2000 }, mockFetch);
  assert.equal(trace.statusCode, 200);
  assert.equal(trace.finalUrl, 'https://acme.test/new');
  assert.equal(trace.redirectHops, 2);
  assert.equal(trace.hasRedirectLoop, false);

  const loopTrace = await fetchWithRedirectTrace('https://acme.test/loop-a', { timeoutMs: 2000 }, mockFetch);
  assert.equal(loopTrace.hasRedirectLoop, true);
});

test('checkLinkStatus falls back from HEAD 405 to GET and flags broken 404s', async () => {
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url === 'https://acme.test/no-head') {
      if (init?.method === 'HEAD') return new Response(null, { status: 405 });
      return new Response('ok', { status: 200 });
    }
    return new Response(null, { status: 404 });
  };

  const ok = await checkLinkStatus('https://acme.test/no-head', { timeoutMs: 2000 }, mockFetch);
  assert.equal(ok.isBroken, false);
  assert.equal(ok.statusCode, 200);

  const broken = await checkLinkStatus('https://acme.test/missing', { timeoutMs: 2000 }, mockFetch);
  assert.equal(broken.isBroken, true);
  assert.equal(broken.statusCode, 404);
});

test('auditSite crawls internal pages, detects broken links and broken #fragments, and checks llms.txt', async () => {
  const pages: Record<string, { status: number; body: string; contentType?: string }> = {
    'https://site.test/robots.txt': {
      status: 200,
      contentType: 'text/plain',
      body: 'User-agent: *\nDisallow: /private\n',
    },
    'https://site.test/llms.txt': {
      status: 200,
      contentType: 'text/plain',
      body: '# Site LLMs\n> Docs for AI agents\n',
    },
    'https://site.test/': {
      status: 200,
      contentType: 'text/html',
      body: `<html lang="en"><head>
        <title>Site Home — Fast Developer Platform</title>
        <meta name="description" content="Build reliable developer APIs and monitor site health with zero overhead." />
        <link rel="canonical" href="https://site.test/" />
        <meta property="og:title" content="Site Home" />
        <meta property="og:image" content="https://site.test/og.png" />
      </head><body>
        <h1>Welcome to Site</h1>
        <a href="/docs#valid-section">Valid Anchor</a>
        <a href="/docs#missing-section">Broken Anchor</a>
        <a href="/dead-link">Dead Link</a>
        <a href="/private/secret">Disallowed Link</a>
        <a href="https://external.test/ok">External OK</a>
      </body></html>`,
    },
    'https://site.test/docs': {
      status: 200,
      contentType: 'text/html',
      body: `<html lang="en"><head>
        <title>Documentation — Site Platform</title>
        <meta name="description" content="Developer documentation for Site Platform endpoints and guides." />
        <link rel="canonical" href="https://site.test/docs" />
      </head><body>
        <h1 id="valid-section">Docs</h1>
      </body></html>`,
    },
    'https://site.test/private/secret': {
      status: 200,
      contentType: 'text/html',
      body: '<html><head><title>Secret</title></head><body><h1>Secret</h1></body></html>',
    },
    'https://external.test/ok': {
      status: 200,
      contentType: 'text/html',
      body: '<html></html>',
    },
  };

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    const entry = pages[url];
    if (!entry) return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/html' } });
    return new Response(entry.body, {
      status: entry.status,
      headers: { 'content-type': entry.contentType ?? 'text/html' },
    });
  };

  const options = validateInput({
    startUrls: ['https://site.test/'],
    maxPages: 10,
    maxDepth: 1,
    checkExternalLinks: true,
    checkFragmentTargets: true,
    respectRobotsTxt: true,
  });

  const result = await auditSite(options, mockFetch);
  assert.equal(result.errors.length, 0);
  // Home + /docs + /dead-link (404). /private/secret is skipped because robots.txt disallows /private.
  assert.equal(result.pages.length, 3);

  const home = result.pages.find((p) => p.url === 'https://site.test/');
  assert.ok(home);
  assert.equal(home.hasRobotsTxt, true);
  assert.equal(home.hasLlmsTxt, true);
  assert.equal(home.brokenLinksCount, 1);
  assert.equal(home.brokenLinks[0].url, 'https://site.test/dead-link');
  assert.equal(home.brokenFragmentLinksCount, 1);
  assert.equal(home.brokenFragmentLinks[0].fragment, 'missing-section');

  const disallowedCrawled = result.pages.some((p) => p.url === 'https://site.test/private/secret');
  assert.equal(disallowedCrawled, false);
});
