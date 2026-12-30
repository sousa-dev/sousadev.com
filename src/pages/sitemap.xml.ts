import type { APIRoute } from 'astro';
import { LOCALES, otherLocale, type Locale } from '../lib/i18n';
import { ROUTES, path, articlePath, absolute, type RouteKey } from '../lib/routes';
import { getArticles, getTranslation, articleSlug } from '../lib/blog';
import { modifiedDate } from '../lib/discovery.ts';
import { GUIDE_PATH } from '../lib/guide';

/**
 * Built from the same route helper the links use, so the sitemap cannot drift
 * from the pages or from the trailing-slash policy. 404 pages are excluded.
 */
export const GET: APIRoute = async () => {
  const entries: { loc: string; lastmod?: string; alternates: { hreflang: string; href: string }[] }[] = [];

  for (const key of Object.keys(ROUTES) as RouteKey[]) {
    for (const locale of LOCALES) {
      entries.push({
        loc: absolute(path(locale, key)),
        alternates: LOCALES.map((code) => ({ hreflang: code, href: absolute(path(code, key)) })),
      });
    }
  }

  // English only, so it lists no alternates.
  entries.push({ loc: absolute(GUIDE_PATH), alternates: [] });

  for (const locale of LOCALES) {
    const articles = await getArticles(locale as Locale);
    for (const article of articles) {
      const other = otherLocale(locale as Locale);
      const translation = await getTranslation(article, other);
      const versions = [
        { hreflang: locale, article },
        ...(translation ? [{ hreflang: other, article: translation }] : []),
      ];
      entries.push({
        loc: absolute(articlePath(locale as Locale, articleSlug(article))),
        lastmod: modifiedDate(article).toISOString(),
        // Alternates only when there is more than one language to list.
        alternates:
          versions.length > 1
            ? versions.map((version) => ({
                hreflang: version.hreflang,
                href: absolute(articlePath(version.hreflang as Locale, articleSlug(version.article))),
              }))
            : [],
      });
    }
  }

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries.map((entry) =>
      [
        '  <url>',
        `    <loc>${entry.loc}</loc>`,
        // Only articles carry a real date.
        ...(entry.lastmod ? [`    <lastmod>${entry.lastmod}</lastmod>`] : []),
        ...entry.alternates.map(
          (alt) =>
            `    <xhtml:link rel="alternate" hreflang="${alt.hreflang}" href="${alt.href}" />`,
        ),
        '  </url>',
      ].join('\n'),
    ),
    '</urlset>',
    '',
  ].join('\n');

  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
