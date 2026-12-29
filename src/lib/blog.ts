import { getCollection, type CollectionEntry } from 'astro:content';
import type { Locale } from './i18n';
import { isLive, loadHubArticles, type HubArticle } from './hub.ts';

export type OwnArticle = CollectionEntry<'blog'>;
/** An article of this repository, or a live post from the blog hub. */
export type Article = OwnArticle | HubArticle;

export const isHubArticle = (article: Article): article is HubArticle => 'html' in article;

async function loadArticles(): Promise<Article[]> {
  const own = (await getCollection('blog')).filter(
    (entry) => import.meta.env.DEV || entry.data.draft !== true,
  );
  const now = new Date();
  const hub = await loadHubArticles({
    dir: process.env.BLOG_CONTENT_DIR,
    now,
    ownSlugs: own.map(articleSlug),
  });
  const live = own.filter((entry) => import.meta.env.DEV || isLive(entry.data.pubDate, now));
  return [...live, ...hub].sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

let built: Promise<Article[]> | undefined;

/** Read once per build, so that the list, pages and sitemap agree on what is live. */
function allArticles(): Promise<Article[]> {
  if (import.meta.env.DEV) return loadArticles();
  return (built ??= loadArticles());
}

/** Articles for one language, newest first. */
export async function getArticles(locale: Locale): Promise<Article[]> {
  return (await allArticles()).filter((entry) => entry.data.locale === locale);
}

/** The same article in the other language, when one exists. */
export async function getTranslation(
  article: Article,
  locale: Locale,
): Promise<Article | undefined> {
  return (await getArticles(locale)).find(
    (entry) => entry.data.translationKey === article.data.translationKey,
  );
}

/** Covers of live hub posts, by file name. */
export async function getHubCovers(): Promise<Map<string, string>> {
  const covers = new Map<string, string>();
  for (const article of await allArticles()) {
    if (isHubArticle(article) && article.cover) {
      covers.set(article.cover.src.split('/').pop()!, article.cover.file);
    }
  }
  return covers;
}

/** Slug without the locale folder, so `/blog/x` and `/pt/blog/x` pair up. */
export function articleSlug(article: Article): string {
  return article.id.replace(/^(en|pt)\//, '');
}

export function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
