/** Sitemap dates, RSS, llms.txt lines and related posts: src/lib/discovery.ts. */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { escapeXml, markdownLink, modifiedDate, relatedArticles, rssFeed } from '../src/lib/discovery.ts';
import { isLive, loadHubArticles } from '../src/lib/hub.ts';
import { HUB, KEY, hubPost, mockHub } from './blog-fixtures.mjs';
import { syncBlog } from './blog-sync.mjs';

const article = (id, day, tags, data = {}) => ({
  id: `en/${id}`,
  tags,
  data: { title: id, description: `About ${id}.`, pubDate: new Date(`2026-01-${day}T10:00:00Z`), ...data },
});
const feed = (articles) =>
  rssFeed({
    title: 'Blog & more',
    description: 'Notes.',
    language: 'en',
    link: 'https://sousadev.com/blog',
    self: 'https://sousadev.com/rss.xml',
    articles,
    urlOf: ({ id }) => `https://sousadev.com/blog/${id.slice(3)}`,
  });

test('an article is live from its exact time', () => {
  const at = new Date('2026-01-15T14:00:00Z');
  assert.equal(isLive(at, new Date('2026-01-15T13:59:59Z')), false);
  assert.equal(isLive(at, at), true);
});

test('the modified date is never before publication', () => {
  const pubDate = new Date('2026-01-15T14:00:00Z');
  const later = new Date('2026-02-01T00:00:00Z');
  assert.deepEqual(modifiedDate({ data: { pubDate } }), pubDate);
  assert.deepEqual(modifiedDate({ data: { pubDate, updatedDate: new Date('2026-01-01') } }), pubDate);
  assert.deepEqual(modifiedDate({ data: { pubDate, updatedDate: later } }), later);
});

test('related posts: shared tags, then date, never the article itself, at most three', () => {
  const self = article('self', '20', ['Security', 'launch']);
  const all = [
    self,
    article('newest', '19', ['other']),
    article('untagged', '18', undefined),
    article('one-new', '12', ['launch']),
    article('one-old', '11', ['security', 'security']),
    article('two', '01', ['launch', 'security']),
  ];
  const ids = (list) => list.map(({ id }) => id.slice(3));
  assert.deepEqual(ids(relatedArticles(self, all)), ['two', 'one-new', 'one-old']);
  assert.deepEqual(ids(relatedArticles(all[2], all)), ['self', 'newest', 'one-new']);
  assert.deepEqual(relatedArticles(self, [self]), []);
});

test('a future post is in neither the feed nor the related posts', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'blog-discovery-'));
  try {
    const hub = mockHub();
    hub.posts = [
      hubPost('a'),
      hubPost('b'),
      hubPost('future', { publish_at: '2026-01-15T14:00:01Z' }),
    ];
    await syncBlog({ key: KEY, hubUrl: HUB, dir, fetchImpl: hub.fetch });
    const load = (now) => loadHubArticles({ dir, now: new Date(now) });
    const before = await load('2026-01-15T14:00:00Z');
    assert.doesNotMatch(feed(before), /future/);
    assert.deepEqual(relatedArticles(before[0], before).map(({ id }) => id), ['en/post-b']);
    assert.match(feed(await load('2026-01-15T14:00:01Z')), /post-future/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the feed is escaped, dated and valid without posts', () => {
  const xml = feed([article('a', '15', ['R&D'], { title: 'A <b> & "c" ]]>\u0000\u000b', description: '' })]);
  assert.match(xml, /<title>A &lt;b&gt; &amp; &quot;c&quot; \]\]&gt;<\/title>/);
  assert.match(xml, /<category>R&amp;D<\/category>/);
  assert.match(xml, /<pubDate>Thu, 15 Jan 2026 10:00:00 GMT<\/pubDate>/);
  assert.equal(xml.match(/<description>/g).length, 1);
  assert.doesNotMatch(feed([]), /<item>|lastBuildDate|Invalid/);
  assert.equal(escapeXml('é 😀\ud800'), 'é 😀');
});

test('llms.txt lines stay on one line and keep the link whole', () => {
  assert.equal(markdownLink('A [b]\nc', 'https://x.test', 'One\n# two'), '- [A \\[b\\] c](https://x.test): One # two');
  assert.equal(markdownLink('A', 'https://x.test'), '- [A](https://x.test)');
});
