# Technical SEO Broken Link Checker & Redirect Chain Auditor API

Audit any website over pure HTTP for **broken links (`4xx`/`5xx`)**, **broken `#fragment` anchors**, **multi-hop redirect chains & loops**, **canonical mismatches**, **`noindex` / `robots.txt` blocks**, **OpenGraph / Twitter Cards**, **JSON-LD structured data**, and **`llms.txt` AI-readiness**—at **\$2.00 per 1,000 pages** (`$0.002 / page`, **\$0 start fee**), **93%–95% cheaper** than browser-based SEO crawlers.

Built by **Apex Automation Labs** for **SEO agencies**, **DevOps CI/CD link checks**, **n8n & Make.com monitoring workflows**, and **AI coding/SEO agents (MCP)** that want structured, flat JSON with zero Playwright overhead.

### Verified Apify Cloud Benchmark (128 MB RAM)
- **Live Cloud Run (`r70NEmWlGWxzmfkGd`):** Audited 5 pages (`depth: 1`) with external link verification and `#fragment` anchor target checks enabled in **4.23s total**.
- **Memory Footprint:** **59.1 MB peak RAM** (`46.7 MB` average) inside a `128 MB` container.
- **Compute Efficiency:** **`0.0001469` Compute Units** (`~0.0294 CU / 1,000 pages`, **\$0.000209** platform cost, **99.4%+ net compute margin**).

---

## Zero-Browser HTTP API vs Headless Browser Scrapers

| Metric / Capability | Technical SEO Broken Link Checker (This Actor) | Headless Browser SEO Crawlers (Lighthouse / Chromium) |
|---|---|---|
| **Container RAM Footprint** | **59.1 MB peak** (runs in **128 MB RAM**) | 2,048–4,096+ MB RAM per container |
| **Runtime Speed (5 Pages, Depth 1)** | **4.23 seconds** (with link & `#fragment` checks) | 30–90+ seconds (full DOM render per URL) |
| **Compute Cost per 1,000 Pages** | **~0.0294 CU** (~$0.012 Apify compute) | 0.50–2.00+ CU ($0.20–$0.80+ compute) |
| **Pricing per 1,000 Pages** | **\$2.00 / 1,000 pages** (`$0` start fee) | \$30.00–\$40.00 / 1,000 pages |
| **Redirect & Header Fidelity** | Traces exact HTTP `301`/`302`/`307`/`308` chains (`redirect: 'manual'`) + `X-Robots-Tag` | Often obscures intermediate hops behind browser history |
| **Broken `#Fragment` Checking** | Verifies destination `id="..."` & `<a name="...">` targets automatically | Rarely checked natively without custom scripts |
| **In-Flight Link Deduplication** | Shared nav/footer links checked once per run via shared promise cache | Re-fetches or stalls tabs on duplicate links |

---

## Key Technical SEO & AI-Readiness Capabilities

- **Manual Redirect Chain Tracing & Loop Detection:** Traces every `301`/`302`/`307`/`308` hop, measures `redirectHops`, records `redirectChain`, and flags infinite redirect loops.
- **Broken `#Fragment` Anchor Verification:** Unlike link checkers that stop at HTTP `200`, verifies whether `/docs#pricing` actually matches an `id` or `<a name>` target on the destination page.
- **`HEAD` -> `GET` Link Fallback + Deduplication:** Checks outgoing internal and external links via pooled `HEAD` requests (falling back to `GET` on `400`/`403`/`405`/`501`) with an in-flight deduplication cache.
- **On-Page SEO, JSON-LD & `llms.txt` Audits:** Inspects `<title>`, `<meta name="description">`, `<link rel="canonical">`, `meta robots` + `X-Robots-Tag`, `<h1>`–`<h2>`, missing image `alt`, JSON-LD `@type` syntax, OpenGraph/Twitter tags, `/robots.txt`, and `/llms.txt`.
- **Actionable `seoScore` (`0–100`) & `RUN_SUMMARY`:** Computes a deterministic score and `issues[]` list per page plus a site-wide `RUN_SUMMARY` in the Key-Value Store.

---

## Quick Start Input JSON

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

### Key Input Parameters
- **`startUrls`**: Array of HTTP/HTTPS URLs (or `{"url": "https://..."}` objects).
- **`maxPages`**: Strict Pay-Per-Event cost cap (`1`–`5000`, default `20`).
- **`maxDepth`**: `0` audits only the exact `startUrls`; `1`–`5` crawls same-origin internal links breadth-first.
- **`includeLinkDetails`**: Set to `false` to omit `brokenLinks`, `redirectingLinks`, and `brokenFragmentLinks` arrays for compact MCP/LLM payloads.

---

## Sample Output JSON (Verified Live Cloud Run)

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
  "h1Texts": ["Apify Documentation"],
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

## MCP & n8n Quick-Start

### Native MCP Integration (`mcp.apify.com`)

Connect this Actor directly to **Claude Desktop**, **Cursor**, or **Windsurf** via Apify's official Streamable HTTP MCP server. Replace `<YOUR_APIFY_TOKEN>` with your Apify API token.

#### Claude Desktop (`claude_desktop_config.json`)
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

#### Cursor (`.cursor/mcp.json`) & Windsurf (`mcp_config.json`)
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
*(In Windsurf `~/.codeium/windsurf/mcp_config.json`, replace `"url"` with `"serverUrl"`.)*

#### Ready-to-Use AI Agent Prompts
1. **Pre-Deploy Broken Link Check:** *"Run `http-seo-link-auditor` on `https://my-site.com` with `maxPages: 50` and `maxDepth: 2`, and list every page with broken links, broken `#fragment` anchors, or redirect chains."*
2. **AI-Readiness & Metadata Audit:** *"Audit `https://my-site.com` and `https://my-site.com/pricing` (`maxDepth: 0`) and report whether `llms.txt`, canonical tags, OpenGraph images, and JSON-LD schemas are properly configured."*

### n8n & Make.com Synchronous API Setup

Import-ready workflow JSON is available in [`distribution/n8n_workflow.json`](https://github.com/tikzyre8-cmyk/http-seo-link-auditor/blob/main/distribution/n8n_workflow.json).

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

- **Make.com:** Add **Apify -> Run an Actor** (`deliberate_gratitude_shj/http-seo-link-auditor`, **Run synchronously** enabled), filter for `brokenLinksCount > 0` or `criticalIssuesCount > 0`, and send alerts to Slack, Discord, or Linear.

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

**1. Why use an HTTP-first broken link checker instead of a headless browser SEO crawler?**  
Browser crawlers cost \$30–\$40 per 1,000 pages because Chromium consumes gigabytes of RAM. Server-rendered, static, and SSR/SSG sites return canonical tags, HTTP status codes, redirect headers, OpenGraph tags, JSON-LD, and links directly in initial HTML—letting this Actor run in 128 MB RAM for \$2.00 / 1,000 pages.

**2. How does broken `#fragment` anchor verification work?**  
When a page links to `/docs#pricing`, the auditor inspects the destination HTML for a matching `id="pricing"` or `<a name="pricing">` target and flags missing anchors in `brokenFragmentLinks`.

**3. What if a target server blocks `HEAD` requests with `405` or `403`?**  
The link verifier automatically falls back to a lightweight `GET` check whenever `HEAD` returns `400`, `403`, `405`, or `501`, preventing false-positive broken link reports.

**4. Does this Actor audit `robots.txt` and `llms.txt` for AI search readiness?**  
Yes. It checks each origin once for `/robots.txt` (reporting `hasRobotsTxt` and `robotsDisallowsPage`) and `/llms.txt` (reporting `hasLlmsTxt`), helping teams verify both search engine rules and LLM discoverability.

**5. How can I shrink the JSON output for MCP AI agents or CI webhooks?**  
Set `includeLinkDetails: false` to omit per-link arrays while preserving all counts (`brokenLinksCount`, `redirectingLinksCount`, `brokenFragmentLinksCount`), `seoScore`, and `issues`.

---

## More Fast Zero-Browser Tools by Apex Automation Labs

| Tool | Primary Use Case | Pricing (PPE, \$0 Start) | Verified Peak RAM & Speed | Apify Store Link |
|---|---|---|---|---|
| **ATS Job Board Scraper API** | Greenhouse, Lever, Ashby, Workable, SmartRecruiters & `/careers` discovery | **\$2.00 / 1k jobs** | 75.1 MB RAM · 3.39s (3 boards) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/ats-jobs-extractor) |
| **Domain Security & Tech Stack API** | DNS, email host, SPF/DMARC score, RDAP age, SSL/TLS & CDN stack | **\$2.00 / 1k domains** | 58.5 MB RAM · 2.45s analysis (5 domains) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/domain-intel-api) |
| **Shopify Product & Price Scraper API** | Catalogs, variants, compare-at discounts, SKUs, stock & sitemaps | **\$1.00 / 1k products** | 54.1 MB RAM · 2.59s (30 products) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/shopify-catalog-monitor) |
| **B2B Website Email & Contact Extractor** | Role vs. personal emails, phones, 7 social profiles & JSON-LD | **\$2.00 / 1k domains** | 101.1 MB RAM · 5.06s extraction (5 domains) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/b2b-contact-social-extractor) |
| **Website to Markdown Crawler (RAG & n8n)** | Clean LLM Markdown, token counts, boilerplate stripping & `/llms.txt` | **\$1.00 / 1k pages** | 39.8 MB RAM · 2.97s (5 sites) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/fast-http-markdown-crawler) |
| **Universal E-Commerce JSON-LD Price Scraper** | Cross-platform JSON-LD (`Product`/`ProductGroup`), OG & Microdata | **\$1.50 / 1k products** | 39.7 MB RAM · 2.91s (3 fast URLs) | [Open in Apify Store](https://apify.com/deliberate_gratitude_shj/universal-ecommerce-schema-api) |

*Explore the open-source portfolio hub on GitHub: [Apex Automation Labs (`tikzyre8-cmyk`)](https://github.com/tikzyre8-cmyk/tikzyre8-cmyk) · [All Actors on Apify Store](https://apify.com/deliberate_gratitude_shj).*
