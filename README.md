# HTTP Technical SEO, Broken Link & Redirect Auditor

Audit any website over pure HTTP for **broken links (`4xx`/`5xx`)**, **broken `#fragment` anchors**, **multi-hop redirect chains & loops**, **canonical mismatches**, **`noindex` / `robots.txt` blocks**, **OpenGraph / Twitter Cards**, **JSON-LD structured data**, and **`llms.txt` AI-readiness**—at **\$2.00 per 1,000 pages** (93%–95% cheaper than browser-based SEO crawlers).

Built for **SEO agencies**, **DevOps CI/CD link checks**, **n8n & Make.com monitoring workflows**, and **AI coding/SEO agents (MCP)** that want structured, flat JSON with zero Playwright overhead.

---

## Why Use This Actor Instead of Heavy Browser Crawlers?

- **Pure HTTP-First Speed (128 MB RAM):** Audits pages, traces redirect chains manually (`301`/`302`/`307`/`308`), and verifies links using pooled `HEAD` requests (with automatic `GET` fallback on `405`/`403`)—no headless Chromium lag or paid proxy requirement.
- **Broken `#Fragment` Anchor Verification:** Unlike basic link checkers that stop at HTTP `200`, this auditor checks whether internal `#section-id` links actually match an `id` or `name` target on the destination page.
- **In-Flight Link Deduplication Cache:** Shared footer/header links across dozens of pages are checked only once per run, keeping runtimes fast and compute unit usage ultra-low.
- **Modern AI & Technical SEO Signals:** Checks `<title>`, `<meta name="description">`, `<link rel="canonical">`, `meta robots` + `X-Robots-Tag`, `<h1>`–`<h2>`, missing image `alt`, JSON-LD `@type` validation, OpenGraph/Twitter tags, `robots.txt`, and `/llms.txt`.
- **Actionable `seoScore` & `RUN_SUMMARY`:** Computes a deterministic `0–100` `seoScore` per page plus a site-wide `RUN_SUMMARY` record in the Key-Value Store.

---

## Quick Start Input

Click **Start** immediately using the built-in defaults, or paste this JSON:

```json
{
  "startUrls": [
    "https://example.com",
    "https://docs.apify.com/platform"
  ],
  "maxPages": 20,
  "maxDepth": 1,
  "checkExternalLinks": true,
  "checkFragmentTargets": true,
  "respectRobotsTxt": true,
  "includeLinkDetails": true,
  "maxLinksPerPage": 100,
  "concurrency": 8,
  "timeoutMs": 12000
}
```

### Key Input Options
- **`startUrls`**: Array of HTTP/HTTPS URLs (or `{"url": "https://..."}` objects).
- **`maxPages`**: Strict Pay-Per-Event cost cap (`1`–`5000`, default `20`).
- **`maxDepth`**: `0` audits only the exact `startUrls`; `1`–`5` crawls same-origin internal links breadth-first.
- **`includeLinkDetails`**: Toggle `brokenLinks`, `redirectingLinks`, and `brokenFragmentLinks` arrays (`false` for ultra-compact MCP/LLM payloads).

---

## Sample Output JSON (Verified Live Run)

Verbatim dataset item from auditing `https://docs.apify.com/platform`:

```json
{
  "url": "https://docs.apify.com/platform",
  "finalUrl": "https://docs.apify.com/",
  "statusCode": 200,
  "redirectHops": 1,
  "redirectChain": [
    {
      "url": "https://docs.apify.com/platform",
      "statusCode": 301
    }
  ],
  "hasRedirectLoop": false,
  "responseTimeMs": 1170,
  "contentType": "text/html; charset=utf-8",
  "contentLengthBytes": 16239,
  "seoScore": 81,
  "title": "Apify Documentation",
  "titleLength": 19,
  "metaDescription": null,
  "metaDescriptionLength": 0,
  "canonicalUrl": "https://docs.apify.com/",
  "canonicalStatus": "match",
  "metaRobots": null,
  "xRobotsTag": null,
  "isIndexable": true,
  "lang": "en",
  "h1Count": 1,
  "h1Texts": [
    "Apify Documentation"
  ],
  "h2Count": 8,
  "wordCount": 615,
  "imagesTotal": 22,
  "imagesMissingAlt": 0,
  "ogTitle": "Apify Documentation",
  "ogDescription": null,
  "ogImage": "https://apify.com/og-image/docs-article",
  "twitterCard": "summary_large_image",
  "jsonLdTypes": [],
  "hasInvalidJsonLd": false,
  "hasRobotsTxt": true,
  "robotsDisallowsPage": false,
  "hasLlmsTxt": true,
  "internalLinksCount": 59,
  "externalLinksCount": 44,
  "brokenLinksCount": 0,
  "redirectingLinksCount": 6,
  "brokenFragmentLinksCount": 0,
  "brokenLinks": [],
  "redirectingLinks": [
    {
      "url": "https://docs.apify.com/cli",
      "finalUrl": "https://docs.apify.com/cli/docs",
      "statusCode": 200,
      "redirectHops": 1,
      "anchorText": "CLI",
      "isExternal": false,
      "error": null
    }
  ],
  "brokenFragmentLinks": [],
  "issuesCount": 3,
  "criticalIssuesCount": 0,
  "issues": [
    {
      "severity": "info",
      "code": "SINGLE_REDIRECT",
      "message": "URL redirects once before reaching its final destination."
    },
    {
      "severity": "warning",
      "code": "MISSING_META_DESCRIPTION",
      "message": "Missing meta description."
    },
    {
      "severity": "info",
      "code": "REDIRECTING_LINKS",
      "message": "Found 6 outgoing link(s) that redirect."
    }
  ],
  "depth": 0,
  "auditedAt": "2026-12-03T18:21:36.766Z"
}
```

---

## Native MCP Integration Guide (`mcp.apify.com`)

Connect this Actor directly to **Claude Desktop**, **Cursor**, or **Windsurf** via Apify's official hosted MCP server. Replace `<YOUR_APIFY_TOKEN>` with your Apify API token.

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "apify-seo-auditor": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.apify.com/?actors=deliberate_gratitude_shj/http-seo-link-auditor",
        "--header",
        "Authorization: Bearer <YOUR_APIFY_TOKEN>"
      ]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "apify-seo-auditor": {
      "url": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/http-seo-link-auditor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

### Windsurf (`~/.codeium/windsurf/mcp_config.json`)
```json
{
  "mcpServers": {
    "apify-seo-auditor": {
      "serverUrl": "https://mcp.apify.com/?actors=deliberate_gratitude_shj/http-seo-link-auditor",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

### Ready-to-Use AI Agent Prompts
1. **Pre-Deploy Broken Link Check:** *"Run the HTTP Technical SEO & Link Auditor on `https://my-site.com` with `maxPages: 50` and `maxDepth: 2`, and list every page that has broken links, broken `#fragment` anchors, or redirect chains."*
2. **AI-Readiness & Metadata Audit:** *"Audit `https://my-site.com` and `https://my-site.com/pricing` (`maxDepth: 0`) and report whether `llms.txt`, canonical tags, OpenGraph images, and JSON-LD schemas are properly configured."*

---

## n8n & Make.com Quick Guide

### n8n Setup (HTTP Request Node)
- **Method:** `POST`
- **URL:** `https://api.apify.com/v2/acts/deliberate_gratitude_shj~http-seo-link-auditor/run-sync-get-dataset-items?token=<YOUR_APIFY_TOKEN>`
- **Headers:** `Content-Type: application/json`
- **Body:**
```json
{
  "startUrls": ["https://your-site.com"],
  "maxPages": 25,
  "maxDepth": 1,
  "checkExternalLinks": true,
  "checkFragmentTargets": true
}
```

### Make.com Setup
1. Add the **Apify → Run an Actor** module (select this Actor and paste the JSON body above) with **Run synchronously** enabled.
2. Connect **Apify → Get Dataset Items** using `defaultDatasetId`, filter for `brokenLinksCount > 0` or `criticalIssuesCount > 0`, and route alerts to Slack, Discord, or Linear.

---

## Transparent Pay-Per-Event Pricing

Simple, predictable **Pay-Per-Event (PPE)** billing — **\$0.00 actor start fee** and **\$0.002 per audited page** (\$2.00 per 1,000 pages). Test free with Apify's monthly \$5 free developer credit (up to 2,500 audited pages/month free).

| Pages Audited | Event Rate (`page-audited`) | Estimated Total Cost |
|---:|---:|---:|
| **20 pages** (Default Quick Audit) | \$0.002 / page | **\$0.04** |
| **100 pages** | \$0.002 / page | **\$0.20** |
| **1,000 pages** | \$0.002 / page | **\$2.00** |
| **5,000 pages** | \$0.002 / page | **\$10.00** |

*Set `maxPages` (default `20`) or Apify's `maxTotalChargeUsd` budget limit to guarantee exact spend control.*

---

## Frequently Asked Questions (FAQ)

**1. Why use an HTTP-first SEO auditor instead of a headless browser crawler?**  
Browser crawlers cost \$30–\$40 per 1,000 pages because Chromium consumes gigabytes of RAM. Server-rendered, static, and SSR/SSG sites serve all canonical tags, status codes, redirect headers, OpenGraph tags, JSON-LD, and links directly in initial HTML over HTTP—letting this Actor run in 128 MB RAM for \$2.00 / 1,000 pages.

**2. How does `#fragment` anchor checking work?**  
When a page links to `/docs#pricing`, the auditor inspects the destination HTML for a matching `id="pricing"` or `<a name="pricing">` target and flags missing anchors in `brokenFragmentLinks`.

**3. What if a target server blocks `HEAD` requests with `405` or `403`?**  
The link verifier automatically falls back to a lightweight `GET` check whenever `HEAD` returns `400`, `403`, `405`, or `501`, preventing false-positive broken link reports.

**4. Does this Actor audit `robots.txt` and `llms.txt`?**  
Yes. It checks each origin once for `/robots.txt` (reporting `hasRobotsTxt` and `robotsDisallowsPage`) and `/llms.txt` (reporting `hasLlmsTxt`), helping teams verify both search crawler rules and LLM discoverability.

**5. Can I keep responses compact for AI agents?**  
Yes. Set `includeLinkDetails: false` to omit per-link arrays while preserving all counts (`brokenLinksCount`, `redirectingLinksCount`, `brokenFragmentLinksCount`), `seoScore`, and `issues`.
