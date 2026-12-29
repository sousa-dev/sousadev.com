import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { renderHubMarkdown } from './hub-markdown.ts';

/**
 * Posts copied from the blog hub by server/blog-sync.mjs, read at build time
 * from BLOG_CONTENT_DIR. Plain Node, so server/blog-build.test.mjs can load it.
 */

type Locale = 'en' | 'pt';

export interface HubCover {
  /** Public path of the copy in dist/. */
  src: string;
  /** File it is copied from. */
  file: string;
  alt: string;
  width?: number;
  height?: number;
}

/** One post in one language, in the shape of an article of the site's own collection. */
export interface HubArticle {
  id: string;
  body: string;
  data: {
    title: string;
    description: string;
    locale: Locale;
    translationKey: string;
    pubDate: Date;
    updatedDate?: Date;
    ogImage?: string;
  };
  html: string;
  cover?: HubCover;
  tags: string[];
  author: string;
}

interface Text {
  title?: unknown;
  summary?: unknown;
  body?: unknown;
  cover_alt?: unknown;
}

interface Options {
  /** Missing or empty directory = no hub posts. */
  dir?: string;
  now?: Date;
  /** Slugs of the site's own articles, which always win. */
  ownSlugs?: Iterable<string>;
  log?: (message: string) => void;
}

const SLUG = /^[A-Za-z0-9_-]{1,200}$/;
const COVER_FILE = /^[a-f0-9]{8,64}\.(png|jpg|webp|gif)$/;

/** The only place that decides whether an article is public yet. */
export const isLive = (publishAt: Date, now: Date) => publishAt.valueOf() <= now.valueOf();

function parseDate(value: unknown, field: string): Date {
  const date = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(date.valueOf())) throw new Error(`invalid ${field}`);
  return date;
}

/** Exact code first, then the language alone: `pt-PT`, then `pt`. */
function textFor(texts: Record<string, Text>, codes: string[]): Text | undefined {
  for (const code of codes) if (texts[code]) return texts[code];
  return undefined;
}

async function toArticles(post: any, dir: string, log: (message: string) => void): Promise<HubArticle[]> {
  const pubDate = parseDate(post.publish_at, 'publish_at');
  const updatedDate = parseDate(post.updated_at ?? post.publish_at, 'updated_at');
  const texts: Record<string, Text> = { ...post.translations, [post.language]: post };
  const byLocale: [Locale, Text | undefined][] = [
    ['en', textFor(texts, ['en', 'en-GB', 'en-US'])],
    ['pt', textFor(texts, ['pt-PT', 'pt'])],
  ];

  let coverFile: string | undefined;
  if (post.cover) {
    const file = path.join(dir, 'covers', String(post.cover.file));
    const usable = COVER_FILE.test(post.cover.file) && (await stat(file).catch(() => null))?.isFile();
    if (usable) coverFile = file;
    else log(`${post.slug}: cover file is missing, using the blog card`);
  }

  const articles: HubArticle[] = [];
  for (const [locale, text] of byLocale) {
    if (!text) continue;
    if (typeof text.title !== 'string' || !text.title.trim()) throw new Error(`missing title (${locale})`);
    if (typeof text.body !== 'string') throw new Error(`missing body (${locale})`);
    const cover: HubCover | undefined = coverFile
      ? {
          src: `/images/blog/${post.cover.file}`,
          file: coverFile,
          alt: String((text !== post && text.cover_alt) || post.cover.alt || ''),
          width: post.cover.width || undefined,
          height: post.cover.height || undefined,
        }
      : undefined;
    articles.push({
      id: `${locale}/${post.slug}`,
      body: text.body,
      data: {
        title: text.title,
        description: typeof text.summary === 'string' ? text.summary : '',
        locale,
        translationKey: post.hub_id,
        pubDate,
        updatedDate,
        ogImage: cover?.src,
      },
      html: await renderHubMarkdown(text.body),
      cover,
      tags: Array.isArray(post.tags) ? post.tags.map(String) : [],
      author: typeof post.author === 'string' ? post.author : '',
    });
  }
  return articles;
}

/**
 * Live hub posts, one entry per language. A post that cannot be used is skipped
 * with a message: it must never stop the build, and with it every deploy. A
 * directory that exists but cannot be read does stop it, because publishing
 * without it would take every hub post off the site.
 */
export async function loadHubArticles({
  dir,
  now = new Date(),
  ownSlugs = [],
  log = (message) => console.warn(`[blog-hub] ${message}`),
}: Options): Promise<HubArticle[]> {
  if (!dir) return [];
  let files: string[];
  try {
    files = (await readdir(path.join(dir, 'posts'))).filter((name) => name.endsWith('.json')).sort();
  } catch (error: any) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const taken = new Set(ownSlugs);
  const articles: HubArticle[] = [];
  for (const name of files) {
    try {
      const post = JSON.parse(await readFile(path.join(dir, 'posts', name), 'utf8'));
      if (typeof post.hub_id !== 'string' || !post.hub_id) throw new Error('missing hub id');
      if (!SLUG.test(post.slug ?? '')) throw new Error('invalid slug');
      if (!isLive(parseDate(post.publish_at, 'publish_at'), now)) continue;
      if (taken.has(post.slug)) throw new Error(`slug "${post.slug}" is already used by another article`);
      articles.push(...(await toArticles(post, dir, log)));
      taken.add(post.slug);
    } catch (error: any) {
      log(`skipped ${name}: ${error?.message ?? error}`);
    }
  }
  return articles;
}
