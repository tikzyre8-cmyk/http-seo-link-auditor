export interface ExtractedLink {
  rawHref: string;
  targetUrl: string;
  fragment: string | null;
  anchorText: string | null;
  isExternal: boolean;
}

export interface ParsedHtmlAudit {
  title: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  metaRobots: string | null;
  lang: string | null;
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
  fragmentTargets: Set<string>;
  links: ExtractedLink[];
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function stripInnerTags(html: string): string {
  return collapseWhitespace(decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')));
}

export function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const rawValue = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = decodeHtmlEntities(rawValue).trim();
  }

  return attrs;
}

function collectJsonLdTypes(node: unknown, out: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdTypes(item, out);
    }
    return;
  }

  const record = node as Record<string, unknown>;
  const typeVal = record['@type'];
  if (typeof typeVal === 'string' && typeVal.trim()) {
    out.add(typeVal.trim());
  } else if (Array.isArray(typeVal)) {
    for (const t of typeVal) {
      if (typeof t === 'string' && t.trim()) {
        out.add(t.trim());
      }
    }
  }

  if (Array.isArray(record['@graph'])) {
    collectJsonLdTypes(record['@graph'], out);
  }
}

function safeDecodeFragment(rawFragment: string): string {
  const stripped = rawFragment.replace(/^#/, '');
  try {
    return decodeURIComponent(stripped);
  } catch {
    return stripped;
  }
}

/**
 * Parses an HTML document into technical SEO signals, fragment targets, and resolved outgoing links.
 */
export function parseHtmlForAudit(html: string, pageUrl: string): ParsedHtmlAudit {
  const jsonLdTypesSet = new Set<string>();
  let hasInvalidJsonLd = false;

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  while ((scriptMatch = scriptRegex.exec(html)) !== null) {
    const attrs = parseAttributes(scriptMatch[1]);
    if (attrs.type && attrs.type.toLowerCase().includes('ld+json')) {
      const jsonText = scriptMatch[2].trim();
      if (jsonText) {
        try {
          const parsed = JSON.parse(jsonText);
          collectJsonLdTypes(parsed, jsonLdTypesSet);
        } catch {
          hasInvalidJsonLd = true;
        }
      }
    }
  }

  // Strip comments, scripts, styles, and noscript before scanning DOM tags and visible text.
  const cleanedHtml = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ');

  const htmlTagMatch = /<html\b([^>]*)>/i.exec(cleanedHtml);
  const lang = htmlTagMatch ? (parseAttributes(htmlTagMatch[1]).lang || null) : null;

  let baseHref = pageUrl;
  const baseTagMatch = /<base\b([^>]*)>/i.exec(cleanedHtml);
  if (baseTagMatch) {
    const baseAttr = parseAttributes(baseTagMatch[1]).href;
    if (baseAttr) {
      try {
        baseHref = new URL(baseAttr, pageUrl).toString();
      } catch {
        baseHref = pageUrl;
      }
    }
  }

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(cleanedHtml);
  const title = titleMatch ? (stripInnerTags(titleMatch[1]) || null) : null;

  let metaDescription: string | null = null;
  let metaRobots: string | null = null;
  let ogTitle: string | null = null;
  let ogDescription: string | null = null;
  let ogImage: string | null = null;
  let twitterCard: string | null = null;

  const metaRegex = /<meta\b([^>]*)>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(cleanedHtml)) !== null) {
    const attrs = parseAttributes(metaMatch[1]);
    const nameKey = (attrs.name ?? attrs.property ?? '').toLowerCase();
    const content = attrs.content ?? '';
    if (!nameKey || !content) continue;

    if (nameKey === 'description' && metaDescription === null) metaDescription = content;
    else if (nameKey === 'robots' && metaRobots === null) metaRobots = content;
    else if (nameKey === 'og:title' && ogTitle === null) ogTitle = content;
    else if (nameKey === 'og:description' && ogDescription === null) ogDescription = content;
    else if (nameKey === 'og:image' && ogImage === null) ogImage = content;
    else if (nameKey === 'twitter:card' && twitterCard === null) twitterCard = content;
  }

  let canonicalUrl: string | null = null;
  const linkRegex = /<link\b([^>]*)>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(cleanedHtml)) !== null) {
    const attrs = parseAttributes(linkMatch[1]);
    const relTokens = (attrs.rel ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    if (relTokens.includes('canonical') && attrs.href && canonicalUrl === null) {
      try {
        canonicalUrl = new URL(attrs.href, baseHref).toString();
      } catch {
        canonicalUrl = attrs.href;
      }
    }
  }

  const h1Texts: string[] = [];
  const h1Regex = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
  let h1Match: RegExpExecArray | null;
  while ((h1Match = h1Regex.exec(cleanedHtml)) !== null) {
    const text = stripInnerTags(h1Match[1]);
    if (text) h1Texts.push(text);
  }

  const h2Matches = cleanedHtml.match(/<h2\b[^>]*>/gi);
  const h2Count = h2Matches ? h2Matches.length : 0;

  let imagesTotal = 0;
  let imagesMissingAlt = 0;
  const imgRegex = /<img\b([^>]*)>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(cleanedHtml)) !== null) {
    imagesTotal++;
    const attrs = parseAttributes(imgMatch[1]);
    if (!('alt' in attrs)) {
      imagesMissingAlt++;
    }
  }

  // Collect all valid #fragment targets (id="..." on any element or name="..." on <a>).
  const fragmentTargets = new Set<string>();
  const idRegex = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/gi;
  let idMatch: RegExpExecArray | null;
  while ((idMatch = idRegex.exec(cleanedHtml)) !== null) {
    const val = decodeHtmlEntities(idMatch[1] ?? idMatch[2] ?? idMatch[3] ?? '').trim();
    if (val) fragmentTargets.add(val);
  }

  const pageOrigin = new URL(pageUrl).origin;
  const links: ExtractedLink[] = [];
  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = anchorRegex.exec(cleanedHtml)) !== null) {
    const attrs = parseAttributes(anchorMatch[1]);
    if (attrs.name) {
      fragmentTargets.add(attrs.name);
    }

    const rawHref = attrs.href;
    if (!rawHref) continue;

    const lowerHref = rawHref.toLowerCase();
    if (
      lowerHref.startsWith('mailto:') ||
      lowerHref.startsWith('tel:') ||
      lowerHref.startsWith('javascript:') ||
      lowerHref.startsWith('data:') ||
      lowerHref.startsWith('sms:')
    ) {
      continue;
    }

    let resolved: URL;
    try {
      resolved = new URL(rawHref, baseHref);
    } catch {
      continue;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      continue;
    }

    const fragment = resolved.hash ? safeDecodeFragment(resolved.hash) : null;
    resolved.hash = '';
    const targetUrl = resolved.toString();
    const anchorText = stripInnerTags(anchorMatch[2]) || null;

    links.push({
      rawHref,
      targetUrl,
      fragment: fragment && fragment.length > 0 ? fragment : null,
      anchorText,
      isExternal: resolved.origin !== pageOrigin,
    });
  }

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(cleanedHtml);
  const textRegion = bodyMatch ? bodyMatch[1] : cleanedHtml;
  const plainText = stripInnerTags(textRegion);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return {
    title,
    metaDescription,
    canonicalUrl,
    metaRobots,
    lang,
    h1Texts,
    h2Count,
    wordCount,
    imagesTotal,
    imagesMissingAlt,
    ogTitle,
    ogDescription,
    ogImage,
    twitterCard,
    jsonLdTypes: [...jsonLdTypesSet],
    hasInvalidJsonLd,
    fragmentTargets,
    links,
  };
}
