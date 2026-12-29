/**
 * What search engines, feed readers and assistants read about the articles:
 * sitemap dates, RSS, llms.txt and related posts. Everything here takes the
 * list from getArticles(), which already leaves out posts that are not live.
 * Plain Node, so server/blog-discovery.test.mjs can load it.
 */

interface Dated {
  data: { pubDate: Date; updatedDate?: Date };
}

interface Listed extends Dated {
  id: string;
  data: Dated['data'] & { title: string; description: string };
  /** Only posts from the hub have tags. */
  tags?: string[];
}

/** A post edited while it waited in the queue was not modified after publication. */
export function modifiedDate({ data }: Dated): Date {
  return new Date(Math.max(data.pubDate.valueOf(), data.updatedDate?.valueOf() ?? 0));
}

/** Most shared tags first, then newest. `candidates` are the articles of one language. */
export function relatedArticles<T extends Listed>(article: Listed, candidates: T[], limit = 3): T[] {
  const normalise = (tags: string[] = []) => new Set(tags.map((tag) => tag.trim().toLowerCase()));
  const own = normalise(article.tags);
  return candidates
    .filter((candidate) => candidate.id !== article.id)
    .map((candidate) => ({
      candidate,
      shared: [...normalise(candidate.tags)].filter((tag) => own.has(tag)).length,
    }))
    .sort(
      (a, b) =>
        b.shared - a.shared || b.candidate.data.pubDate.valueOf() - a.candidate.data.pubDate.valueOf(),
    )
    .slice(0, limit)
    .map(({ candidate }) => candidate);
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

/** Escaped text, without the characters XML 1.0 does not allow at all. */
export function escapeXml(text: string): string {
  return text
    .replace(/[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

interface Feed {
  title: string;
  description: string;
  language: string;
  /** Absolute URL of the blog index. */
  link: string;
  /** Absolute URL of the feed itself. */
  self: string;
  articles: Listed[];
  urlOf: (article: any) => string;
}

export function rssFeed({ title, description, language, link, self, articles, urlOf }: Feed): string {
  const newest = Math.max(...articles.map((article) => modifiedDate(article).valueOf()));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(title)}</title>`,
    `    <link>${escapeXml(link)}</link>`,
    `    <description>${escapeXml(description)}</description>`,
    `    <language>${language}</language>`,
    `    <atom:link href="${escapeXml(self)}" rel="self" type="application/rss+xml" />`,
    ...(articles.length ? [`    <lastBuildDate>${new Date(newest).toUTCString()}</lastBuildDate>`] : []),
    ...articles.flatMap((article) => [
      '    <item>',
      `      <title>${escapeXml(article.data.title)}</title>`,
      `      <link>${escapeXml(urlOf(article))}</link>`,
      `      <guid isPermaLink="true">${escapeXml(urlOf(article))}</guid>`,
      `      <pubDate>${article.data.pubDate.toUTCString()}</pubDate>`,
      ...(article.data.description
        ? [`      <description>${escapeXml(article.data.description)}</description>`]
        : []),
      ...(article.tags ?? []).map((tag) => `      <category>${escapeXml(tag)}</category>`),
      '    </item>',
    ]),
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

/** One line of an llms.txt list. Text stays on its line and cannot end the link early. */
export function markdownLink(title: string, url: string, description = ''): string {
  const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
  const label = oneLine(title).replace(/[\\[\]]/g, '\\$&');
  const note = oneLine(description);
  return `- [${label}](${url})${note ? `: ${note}` : ''}`;
}
