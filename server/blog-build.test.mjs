/** What the build makes of the synced files: src/lib/hub.ts and hub-markdown.ts. */
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadHubArticles } from '../src/lib/hub.ts';
import { isSafeUrl, renderHubMarkdown } from '../src/lib/hub-markdown.ts';
import { HUB, KEY, hubPost, mockHub } from './blog-fixtures.mjs';
import { syncBlog } from './blog-sync.mjs';

let dir;
let hub;
let logged;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'blog-build-'));
  hub = mockHub();
  logged = [];
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const now = new Date('2026-01-15T14:00:00Z');
const load = (options = {}) => loadHubArticles({ dir, now, log: (line) => logged.push(line), ...options });
const sync = () => syncBlog({ key: KEY, hubUrl: HUB, dir, fetchImpl: hub.fetch });

test('no directory, a missing one or an empty one means no hub posts', async () => {
  assert.deepEqual(await load({ dir: undefined }), []);
  assert.deepEqual(await load({ dir: path.join(dir, 'missing') }), []);
  await sync();
  assert.deepEqual(await load(), []);
});

test('a post is absent until its time and present from it', async () => {
  hub.posts = [hubPost('a', { publish_at: '2026-01-15T14:00:00Z' })];
  await sync();
  assert.deepEqual(await load({ now: new Date('2026-01-15T13:59:59Z') }), []);
  assert.equal((await load()).length, 1);
});

test('pt-PT becomes the pt article, and a post without it stays out of Portuguese', async () => {
  hub.posts = [
    hubPost('a', {
      cover: { url: `${HUB}/blog-media/c.png`, alt: 'Cover', width: 1, height: 1 },
      translations: {
        'pt-PT': { title: 'Título', summary: 'Resumo.', body_markdown: 'Olá.', cover_alt: 'Capa' },
      },
    }),
    hubPost('b'),
  ];
  await sync();
  const articles = await load();
  assert.deepEqual(articles.map(({ id }) => id), ['en/post-a', 'pt/post-a', 'en/post-b']);
  const [en, pt] = articles;
  assert.equal(pt.data.title, 'Título');
  assert.equal(pt.data.translationKey, 'a');
  assert.equal(en.data.translationKey, 'a');
  assert.equal(en.cover.alt, 'Cover');
  assert.equal(pt.cover.alt, 'Capa');
  assert.equal(en.data.pubDate.toISOString(), '2026-01-15T14:00:00.000Z');
  assert.equal(en.data.updatedDate.toISOString(), '2026-01-10T09:12:44.000Z');
});

test('a changed post is updated and a removed one is gone', async () => {
  hub.posts = [hubPost('a')];
  await sync();
  hub.posts = [hubPost('a', { revision: 2, title: 'Changed' })];
  await sync();
  assert.equal((await load())[0].data.title, 'Changed');
  hub.posts = [];
  hub.removed = ['a'];
  await sync();
  assert.deepEqual(await load(), []);
});

test('bad posts and taken slugs are skipped with a message', async () => {
  hub.posts = [hubPost('good'), hubPost('mine')];
  await sync();
  await writeFile(path.join(dir, 'posts', 'broken.json'), '{');
  await writeFile(path.join(dir, 'posts', 'undated.json'), JSON.stringify({ hub_id: 'x', slug: 'x', publish_at: 'soon' }));
  const articles = await load({ ownSlugs: ['post-mine'] });
  assert.deepEqual(articles.map(({ id }) => id), ['en/post-good']);
  assert.equal(logged.length, 3);
});

test('markdown: raw HTML, scripts, handlers and unsafe links are dropped', async () => {
  const html = await renderHubMarkdown(
    [
      '# Title',
      'Text <b onclick="x()">bold</b> <script>alert(1)</script>',
      '<script>alert(2)</script>',
      '<iframe src="https://e.test"></iframe>',
      '<svg><a href="javascript:x">y</a></svg>',
      '[js](javascript:alert(1)) [data](data:text/html,x) [split](java&#10;script:x) ![i](javascript:x)',
      '[ok](https://e.test) [mail](mailto:a@e.test) [rel](/contact) [hash](#title)',
    ].join('\n\n'),
  );
  assert.doesNotMatch(html, /<script|<iframe|<svg|<b\b|onclick|javascript:|data:text|java%0Ascript/i);
  assert.doesNotMatch(html, /<h1/);
  assert.match(html, /<h2 id="title">Title<\/h2>/);
  for (const href of ['https://e.test', 'mailto:a@e.test', '/contact', '#title']) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
});

test('markdown: tables, code and images', async () => {
  const html = await renderHubMarkdown(
    '| a | b |\n|:--|--:|\n| 1 | 2 |\n\n```js\nconst a = "</script>";\n```\n\n```nosuchlang\nx\n```\n\n' +
      '![Alt](https://api.sousadev.com/blog-media/a.png)\n\nIt\'s "as written" -- yes\n',
  );
  assert.match(html, /<div class="table-scroll" tabindex="0"><table>/);
  assert.match(html, /text-align: right/);
  assert.match(html, /<pre class="astro-code/);
  assert.doesNotMatch(html, /<\/script>/);
  assert.match(html, /<img src="https:\/\/api\.sousadev\.com\/blog-media\/a\.png" alt="Alt" loading="lazy"/);
  assert.match(html, /"as written" -- yes/);
});

test('safe URLs', () => {
  for (const url of ['https://a', 'HTTP://a', 'mailto:a@b', '/a', 'a/b:c', '#a', '?q=a:b', '']) assert.ok(isSafeUrl(url), url);
  for (const url of ['javascript:x', ' JaVa\tScript:x', 'data:x', 'vbscript:x', 'file:///x', undefined]) {
    assert.ok(!isSafeUrl(url), String(url));
  }
});
