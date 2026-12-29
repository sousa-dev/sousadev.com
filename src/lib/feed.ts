import { articleSlug, getArticles, type Article } from './blog';
import { rssFeed } from './discovery.ts';
import { useTranslations, type Locale } from './i18n';
import { absolute, articlePath, feedPath, path } from './routes';

/** The RSS feed of one language: live articles only, newest first. */
export async function feedResponse(locale: Locale): Promise<Response> {
  const t = useTranslations(locale);
  const body = rssFeed({
    title: t.seo.blog.title,
    description: t.seo.blog.description,
    language: t.meta.htmlLang,
    link: absolute(path(locale, 'blog')),
    self: absolute(feedPath(locale)),
    articles: await getArticles(locale),
    urlOf: (article: Article) => absolute(articlePath(locale, articleSlug(article))),
  });
  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
