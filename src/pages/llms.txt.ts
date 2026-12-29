import type { APIRoute } from 'astro';
import { articleSlug, getArticles } from '../lib/blog';
import { markdownLink } from '../lib/discovery.ts';
import { LOCALES, useTranslations } from '../lib/i18n';
import { ROUTES, absolute, articlePath, path, type RouteKey } from '../lib/routes';
import { services } from '../lib/services';

/**
 * A plain summary of the site for AI assistants (llmstxt.org). All wording comes
 * from the dictionaries, the service data and the articles: write none here.
 */
export const GET: APIRoute = async () => {
  const t = useTranslations('en');
  const lines = [
    `# ${t.seo.siteName}`,
    '',
    `> ${t.seo.home.description}`,
    '',
    t.seo.about.description,
    '',
    `${t.common.email}, ${t.common.phone}`,
    '',
    `## ${t.nav.services}`,
    '',
    ...services.map((service) =>
      markdownLink(service.title.en, absolute(path('en', 'services', service.slug)), service.description.en),
    ),
    '',
    `## ${t.seo.siteName}`,
    '',
    ...(Object.keys(ROUTES) as RouteKey[]).map((key) =>
      markdownLink(t.seo[key].title, absolute(path('en', key)), t.seo[key].description),
    ),
  ];

  for (const locale of LOCALES) {
    const articles = await getArticles(locale);
    if (articles.length === 0) continue;
    const { blog, meta } = useTranslations(locale);
    lines.push(
      '',
      `## ${blog.title} (${meta.localeName})`,
      '',
      ...articles.map((article) =>
        markdownLink(
          article.data.title,
          absolute(articlePath(locale, articleSlug(article))),
          article.data.description,
        ),
      ),
    );
  }

  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
