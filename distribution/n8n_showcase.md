# n8n Showcase Post: Automated Weekly Technical SEO, Broken Link & #Fragment Alerts at \$2/1k Pages

**Title:** Free n8n Template: Weekly Broken Link, #Fragment Anchor & Technical SEO Alerts (Zero Browser Overhead)

Browser-based SEO crawlers cost \$30–\$40 per 1,000 pages and slow down CI/automation pipelines. Instead, almost every technical SEO check—broken `4xx`/`5xx` links, missing `#fragment` anchor targets, multi-hop redirect chains, canonical mismatches, `noindex`, OpenGraph, JSON-LD, `robots.txt`, and `llms.txt`—runs over pure HTTP in **128 MB RAM**.

I built an importable n8n blueprint (`n8n_workflow.json`) powered by **[HTTP Technical SEO, Broken Link & Redirect Auditor](https://apify.com/deliberate_gratitude_shj/http-seo-link-auditor)** that:
1. Runs weekly on a Schedule Trigger (or after every site deploy via Webhook).
2. Crawls up to 50 pages at depth 2 and deduplicates shared navigation/footer link checks.
3. Filters pages with `brokenLinksCount > 0`, `brokenFragmentLinksCount > 0`, or `criticalIssuesCount > 0`.
4. Formats a clean Slack/Discord summary with `seoScore`, HTTP status, and exact broken links.

### Setup (2 Minutes)
1. Import `n8n_workflow.json` into n8n.
2. Add an HTTP Query Auth credential (`token=<YOUR_APIFY_TOKEN>`) to **Run HTTP SEO Auditor (Apify)**.
3. Replace `startUrls` with your production domain (e.g. `https://your-site.com`).
