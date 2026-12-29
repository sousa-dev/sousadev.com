/**
 * Builds the site with posts from a mock blog hub and checks the pages, list,
 * sitemap and images that come out, then runs check-output.mjs on that build.
 * The build stays in reports/hub-dist, so the browser checks can use it:
 *   DIST_DIR=reports/hub-dist npm run test:a11y
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { HUB, KEY, hubPost, mockHub } from '../server/blog-fixtures.mjs';
import { syncBlog } from '../server/blog-sync.mjs';

const root = process.cwd();
const dist = path.join(root, 'reports', 'hub-dist');
const dir = await mkdtemp(path.join(os.tmpdir(), 'hub-build-'));

const BODY = `Intro with \`code\`, a [link](https://example.com) and a [bad one](javascript:alert(1)).

<script>window.hubScript = 1</script>

## A heading that is long enough to wrap on a narrow phone screen

| Option | Reads | Writes | A fairly long column name | Another long column name |
|:--|--:|--:|---|---|
| one | 1 | 2 | some_long_identifier_without_spaces | some text that takes space |

\`\`\`js
const line = "a line of code that is much longer than the width of a phone screen, so it has to scroll"; // note
\`\`\`

### Smaller heading

- [x] done
- plain

> A quote.

![A body image](https://api.sousadev.com/blog-media/body.png)
`;

try {
  const hub = mockHub();
  const cover = { url: `${HUB}/blog-media/c.png`, alt: 'Cover text', width: 1600, height: 900 };
  hub.posts = [
    hubPost('live', {
      title: 'Title </script><script>window.hubTitle = 1</script> — with a dash',
      summary: 'Moving off jQuery in a team of 4 developers.',
      slug: 'fix-404-errors',
      publish_at: '2026-01-15T14:00:00Z',
      updated_at: '2026-02-01T09:00:00Z',
      author_name: 'Example Author',
      body_markdown: BODY,
      cover,
      translations: {
        'pt-PT': { title: 'Título em português', summary: 'Resumo.', body_markdown: BODY, cover_alt: 'Texto da capa' },
      },
    }),
    hubPost('english', { slug: 'english-only' }),
    hubPost('nosummary', { slug: 'no-summary', title: 'Q & A \u000b[draft]', summary: '', publish_at: '2026-01-14T14:00:00Z' }),
    hubPost('future', { slug: 'future-post', title: 'Future title', publish_at: '2999-01-01T00:00:00Z' }),
  ];
  const { errors } = await syncBlog({ key: KEY, hubUrl: HUB, dir, fetchImpl: hub.fetch });
  assert.deepEqual(errors, []);
  // A future cover with bytes of its own, and a file that is not a post.
  const futureFile = path.join(dir, 'posts', 'future.json');
  const future = JSON.parse(await readFile(futureFile, 'utf8'));
  future.cover = { file: `${'f'.repeat(24)}.png`, alt: 'x', width: 1, height: 1 };
  await writeFile(path.join(dir, 'covers', future.cover.file), 'future');
  await writeFile(futureFile, JSON.stringify(future));
  await writeFile(path.join(dir, 'posts', 'broken.json'), '{ not json');

  await rm(dist, { recursive: true, force: true });
  const env = { ...process.env, BLOG_CONTENT_DIR: dir, DIST_DIR: dist };
  const node = (...args) => execFileSync(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] });
  node('node_modules/astro/bin/astro.mjs', 'build', '--outDir', dist);
  node('scripts/copy-legacy-routes.mjs');
  node('scripts/check-output.mjs');

  const read = (file) => readFile(path.join(dist, file), 'utf8');
  const files = (await readdir(dist, { recursive: true })).map(String);
  const en = await read('blog/fix-404-errors/index.html');
  const pt = await read('pt/blog/fix-404-errors/index.html');

  for (const html of [en, pt]) {
    assert.equal(html.match(/<h1\b/g).length, 1);
    // Inside a quoted attribute the text is inert.
    assert.doesNotMatch(html.replace(/content="[^"]*"/g, ''), /<script>window\.hub/);
    assert.doesNotMatch(html, /href="javascript:/);
    assert.match(html, /hreflang="x-default" href="https:\/\/sousadev\.com\/blog\/fix-404-errors"/);
    assert.match(html, /<meta property="og:type" content="article"/);
    assert.match(html, /<meta property="og:image:width" content="1600"/);
    const nodes = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const posting = nodes.find((entry) => entry['@type'] === 'BlogPosting');
    assert.equal(posting.datePublished, '2026-01-15T14:00:00.000Z');
    assert.equal(posting.dateModified, '2026-02-01T09:00:00.000Z');
    assert.ok(posting.headline.startsWith('T'));
    assert.ok(posting.description);
    assert.equal(posting.inLanguage, html === pt ? 'pt-PT' : 'en');
    assert.deepEqual(posting.author, { '@type': 'Person', name: 'Example Author' });
    assert.equal(posting.publisher.name, 'Sousa Dev');
    assert.match(posting.publisher.logo.url, /^https:\/\/sousadev\.com\/logo\//);
    assert.match(posting.image, /^https:\/\/sousadev\.com\/images\/blog\/[a-f0-9]+\.png$/);
  }
  assert.match(en, /rel="canonical" href="https:\/\/sousadev\.com\/blog\/fix-404-errors"/);
  assert.match(pt, /rel="canonical" href="https:\/\/sousadev\.com\/pt\/blog\/fix-404-errors"/);
  assert.match(en, /alt="Cover text"/);
  assert.match(pt, /alt="Texto da capa"/);

  assert.ok(files.includes('blog/english-only/index.html'));
  assert.ok(!files.includes('pt/blog/english-only/index.html'));
  assert.ok(!(await read('pt/blog/index.html')).includes('english-only'));
  assert.match(await read('blog/english-only/index.html'), /og:image" content="https:\/\/sousadev\.com\/og\/en-blog\.png"/);

  // The future post left no trace, its cover included.
  assert.equal(files.filter((file) => file.startsWith('images/blog/')).length, 1);
  assert.ok(!files.some((file) => /future-post|f{24}/.test(file)));
  for (const file of files.filter((name) => /\.(html|xml|txt)$/.test(name))) {
    assert.doesNotMatch(await read(file), /future-post|Future title/, file);
  }

  const sitemap = await read('sitemap.xml');
  const entry = sitemap.split('<url>').find((part) => part.includes('<loc>https://sousadev.com/pt/blog/fix-404-errors</loc>'));
  assert.match(entry, /hreflang="en" href="https:\/\/sousadev\.com\/blog\/fix-404-errors"/);
  assert.match(entry, /hreflang="pt" href="https:\/\/sousadev\.com\/pt\/blog\/fix-404-errors"/);
  assert.match(sitemap, /<loc>https:\/\/sousadev\.com\/blog\/english-only<\/loc>/);
  assert.match(entry, /<lastmod>2026-02-01T09:00:00\.000Z<\/lastmod>/);
  // Articles only: no date is made up for the other pages.
  assert.equal(sitemap.match(/<lastmod>/g).length, 4);

  // Feeds, llms.txt and related posts: live posts of the right language only.
  const links = (text) => [...text.matchAll(/<guid isPermaLink="true">([^<]+)</g)].map((match) => match[1]);
  const [feedEn, feedPt, llms] = await Promise.all(['rss.xml', 'pt/rss.xml', 'llms.txt'].map(read));
  assert.deepEqual(links(feedEn).sort(), ['english-only', 'fix-404-errors', 'no-summary'].map((slug) => `https://sousadev.com/blog/${slug}`));
  assert.deepEqual(links(feedPt), ['https://sousadev.com/pt/blog/fix-404-errors']);
  assert.match(feedEn, /Title &lt;\/script&gt;/);
  assert.match(feedEn, /<title>Q &amp; A \[draft\]<\/title>/);
  assert.match(en, /type="application\/rss\+xml"[^>]*href="https:\/\/sousadev\.com\/rss\.xml"/);
  assert.match(pt, /type="application\/rss\+xml"[^>]*href="https:\/\/sousadev\.com\/pt\/rss\.xml"/);
  for (const url of ['/blog/english-only', '/pt/blog/fix-404-errors', '/services', '/contact']) {
    assert.ok(llms.includes(`](https://sousadev.com${url})`), url);
  }
  assert.match(llms, /- \[Q & A \\\[draft\\\]\]\(https:\/\/sousadev\.com\/blog\/no-summary\)\n/);
  const related = (html) => [...(html.split('id="related-heading"')[1] ?? '').matchAll(/<a href="([^"]*\/blog\/[^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(related(en), ['/blog/english-only', '/blog/no-summary']);
  assert.deepEqual(related(pt), []);

  console.log('Hub build check passed: live, translated, future and broken posts, feeds, llms.txt and related posts');
} finally {
  await rm(dir, { recursive: true, force: true });
}
