# Problem-First Launch Posts (`http-seo-link-auditor`)

---

## 1. Dev.to / Hashnode Technical Engineering Article

**Title:** Why We Replaced \$35/1k Browser SEO Crawlers with a 128 MB Pure-HTTP Link, `#Fragment`, and `llms.txt` Auditor

**Tags:** `typescript`, `seo`, `n8n`, `mcp`

If you run automated broken-link or technical SEO checks in CI/CD or n8n, using a headless Chromium crawler is almost always overkill. Spinning up browser tabs costs **\$30–\$40 per 1,000 pages** and wastes gigabytes of RAM just to read `<link rel="canonical">`, HTTP `301`/`302` headers, `<a href>` targets, and JSON-LD.

Here is how an HTTP-first pipeline handles 95% of technical SEO audits in **128 MB RAM** at **\$2.00 / 1,000 pages**:

1. **Manual Redirect Chain Tracing (`redirect: 'manual'`):** Instead of letting `fetch()` silently follow redirects, trace every `301`/`302`/`307`/`308` hop to record `redirectChain`, `redirectHops`, and catch infinite redirect loops.
2. **`#Fragment` Anchor Verification:** Standard link checkers stop at HTTP `200`, missing broken `/docs#pricing` deep links. Collecting every `id="..."` and `<a name="...">` across crawled HTML lets you flag broken `#fragment` targets with zero extra fetches.
3. **In-Flight Link Deduplication + `HEAD`→`GET` Fallback:** Deduplicate shared header/footer links in a `Map<string, Promise<...>>` and automatically fall back from `HEAD` to `GET` on `405`/`403`/`501`.
4. **AI-Readiness (`llms.txt` + `robots.txt` + JSON-LD):** Audit both search crawler compliance and `/llms.txt` availability in one flat JSON payload.

I packaged this into an open-source TypeScript codebase ([GitHub](https://github.com/tikzyre8-cmyk/http-seo-link-auditor)) and deployed it on Apify ([HTTP Technical SEO, Broken Link & Redirect Auditor](https://apify.com/deliberate_gratitude_shj/http-seo-link-auditor)). In a live Apify Cloud benchmark at **128 MB RAM**, auditing 5 pages (depth 1, external links + `#fragment` checks enabled) completed in **4.23 seconds** using **0.000147 Compute Units** (~59 MB peak memory).

---

## 2. Reddit `r/n8n` Post

**Title:** Built a \$2/1k pure-HTTP technical SEO & broken link auditor for n8n (checks `#fragment` anchors, redirect chains & `llms.txt`)

Sharing a lightweight n8n automation pattern if you run weekly client site audits or post-deploy checks without paying \$30+/1k for browser crawlers:

I built an HTTP-first Apify Actor ([HTTP Technical SEO, Broken Link & Redirect Auditor](https://apify.com/deliberate_gratitude_shj/http-seo-link-auditor)) + open-source TypeScript core ([GitHub](https://github.com/tikzyre8-cmyk/http-seo-link-auditor)) that:
- Traces multi-hop redirect chains (`301`/`302`/`307`/`308`) and loops
- Verifies internal & external links (`HEAD` with automatic `GET` fallback on `405`/`403`) plus broken `#fragment` anchors
- Audits `<title>`, meta descriptions, canonical mismatches, `noindex` / `X-Robots-Tag`, missing image `alt`, JSON-LD, OpenGraph, `robots.txt`, and `llms.txt`
- Outputs a flat `seoScore` (`0–100`) and `issues[]` array ready for Slack/Discord alerts

`distribution/n8n_workflow.json` in the repo imports straight into n8n (`run-sync-get-dataset-items`) and costs \$0.002/page (\$2.00/1,000 pages, testable free inside Apify's \$5 monthly developer credit).

---

## 3. Reddit `r/mcp` / `r/TechnicalSEO` Post

**Title:** [Show r/mcp] Give Claude/Cursor an HTTP technical SEO, broken `#fragment` & redirect chain auditor (128 MB RAM)

Built an open-source TypeScript technical SEO & link auditor ([GitHub](https://github.com/tikzyre8-cmyk/http-seo-link-auditor)) exposed via `mcp.apify.com` so AI coding agents can run post-deploy broken link checks, redirect chain audits, and `llms.txt` / JSON-LD inspections in seconds.

- **MCP endpoint:** `https://mcp.apify.com/?actors=deliberate_gratitude_shj/http-seo-link-auditor`
- **Live Store page:** https://apify.com/deliberate_gratitude_shj/http-seo-link-auditor
- **Live Cloud benchmark:** 4.23s for 5 pages at 128 MB RAM (`0.000147` CU). Feedback welcome!
