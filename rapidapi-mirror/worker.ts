import { auditSite } from '../src/core/auditor.js';
import type { AuditInput } from '../src/core/types.js';
import { InputValidationError, validateInput } from '../src/utils/validate.js';

export interface Env {
  RAPIDAPI_PROXY_SECRET?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'Content-Type, X-RapidAPI-Proxy-Secret',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204 });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return jsonResponse({ status: 'ok', service: 'http-seo-link-auditor' });
    }

    if (env.RAPIDAPI_PROXY_SECRET) {
      const provided = request.headers.get('X-RapidAPI-Proxy-Secret');
      if (provided !== env.RAPIDAPI_PROXY_SECRET) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
    }

    if (url.pathname !== '/v1/audit' && url.pathname !== '/') {
      return jsonResponse(
        { error: 'Not found. POST /v1/audit or GET /v1/audit?url=https://example.com' },
        404,
      );
    }

    try {
      let rawInput: AuditInput;
      if (request.method === 'POST') {
        rawInput = (await request.json()) as AuditInput;
      } else {
        const urlParam = url.searchParams.get('url');
        const maxPagesParam = url.searchParams.get('maxPages');
        const maxDepthParam = url.searchParams.get('maxDepth');
        rawInput = {
          startUrls: urlParam ? urlParam.split(',').map((s) => s.trim()) : [],
          maxPages: maxPagesParam ? Number.parseInt(maxPagesParam, 10) : 5,
          maxDepth: maxDepthParam ? Number.parseInt(maxDepthParam, 10) : 0,
        };
      }

      const options = validateInput(rawInput);
      const result = await auditSite(options);
      return jsonResponse({
        summary: result.summary,
        errors: result.errors,
        pages: result.pages,
      });
    } catch (error) {
      if (error instanceof InputValidationError) {
        return jsonResponse({ error: error.message }, 400);
      }
      return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  },
};
