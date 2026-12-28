import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createBlogServer } from './blog-server.mjs';
import { HUB, KEY, hubPost, mockHub } from './blog-fixtures.mjs';
import { pingIsValid, syncBlog } from './blog-sync.mjs';

let dir;
let hub;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'blog-sync-'));
  hub = mockHub();
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const run = (options = {}) => syncBlog({ key: KEY, hubUrl: HUB, dir, fetchImpl: hub.fetch, ...options });
const stored = async (id) => JSON.parse(await readFile(path.join(dir, 'posts', `${id}.json`), 'utf8'));
const files = async (sub) => (await readdir(path.join(dir, sub))).sort();
const hasFlag = () => stat(path.join(dir, 'rebuild')).then(() => true, () => false);

const BODY = '{"event": "blog.sync", "site": "example", "version": 7}';
const VECTOR = 'v1=7ffedc70b80850fdbee6d1b6b9e951c135566a5ca81cdee0e53ae5679116a6c6';
const NOW = 1767225600_000;

test('signature: the published test vector is accepted, alone or in a list', () => {
  assert.ok(pingIsValid(KEY, '1767225600', VECTOR, BODY, NOW));
  assert.ok(pingIsValid(KEY, '1767225600', `v1=${'0'.repeat(64)}, ${VECTOR}`, BODY, NOW));
  assert.ok(pingIsValid(KEY, '1767225600', VECTOR, Buffer.from(BODY), NOW + 300_000));
});

test('signature: anything else is refused', () => {
  assert.ok(!pingIsValid(KEY, '1767225600', VECTOR, `${BODY} `, NOW));
  assert.ok(!pingIsValid('another-key', '1767225600', VECTOR, BODY, NOW));
  assert.ok(!pingIsValid('', '1767225600', VECTOR, BODY, NOW));
  assert.ok(!pingIsValid(KEY, '1767225600', VECTOR, BODY, NOW + 301_000));
  assert.ok(!pingIsValid(KEY, '1767225600', VECTOR, BODY, NOW - 301_000));
  assert.ok(!pingIsValid(KEY, '1767225600', undefined, BODY, NOW));
  assert.ok(!pingIsValid(KEY, undefined, VECTOR, BODY, NOW));
  assert.ok(!pingIsValid(KEY, '1767225600', 'v1=short', BODY, NOW));
});

test('sync: stores posts, updates only changed ones and drops removed ones', async () => {
  hub.posts = [hubPost('a'), hubPost('b', { publish_at: '2999-01-01T00:00:00Z' })];
  assert.deepEqual(await run(), { updated: 2, removed: 0, errors: [] });
  assert.deepEqual(await files('posts'), ['a.json', 'b.json']);

  hub.posts[0] = hubPost('a', { revision: 2, title: 'New title', slug: 'new-slug' });
  hub.requests.length = 0;
  assert.deepEqual(await run(), { updated: 1, removed: 0, errors: [] });
  assert.equal((await stored('a')).title, 'New title');
  assert.equal((await stored('a')).slug, 'new-slug');
  assert.ok(!hub.requests.some(({ pathname }) => pathname.endsWith('/b/')));

  hub.posts = [];
  hub.removed = ['a', 'never-seen'];
  assert.deepEqual(await run(), { updated: 0, removed: 1, errors: [] });
  // b is missing from the feed but not listed as removed, so it stays.
  assert.deepEqual(await files('posts'), ['b.json']);
});

test('sync: the same ping twice leaves the same data, and still asks for a rebuild', async () => {
  hub.posts = [hubPost('a')];
  await run();
  const before = await readFile(path.join(dir, 'posts', 'a.json'), 'utf8');
  await rm(path.join(dir, 'rebuild'));
  assert.deepEqual(await run(), { updated: 0, removed: 0, errors: [] });
  assert.equal(await readFile(path.join(dir, 'posts', 'a.json'), 'utf8'), before);
  assert.ok(await hasFlag());
});

test('sync: one failed post does not stop the others, a 404 is not an error', async () => {
  hub.posts = [
    hubPost('bad', { broken: true }),
    hubPost('gone', { broken: 404 }),
    hubPost('evil', { slug: '../../x' }),
    hubPost('good'),
  ];
  const result = await run();
  assert.equal(result.updated, 1);
  assert.equal(result.errors.length, 2);
  assert.deepEqual(await files('posts'), ['good.json']);
  assert.ok(await hasFlag());
});

test('sync: ids that are not plain names never reach the file system', async () => {
  hub.posts = [hubPost('../x')];
  hub.removed = ['../../etc/passwd'];
  const result = await run();
  assert.equal(result.errors.length, 2);
  assert.deepEqual(await files('posts'), []);
});

test('sync: a slug of the site itself is refused and reported on every ping', async () => {
  hub.posts = [hubPost('a')];
  assert.match((await run({ ownSlugs: ['post-a'] })).errors[0], /already used/);
  assert.deepEqual(await files('posts'), []);
  await run();
  assert.match((await run({ ownSlugs: ['post-a'] })).errors[0], /already used/);
});

test('sync: covers are copied, retried after a failure and cleaned up', async () => {
  const cover = { url: `${HUB}/blog-media/c.png`, alt: 'A cover', width: 1, height: 1 };
  hub.posts = [hubPost('a', { cover })];
  hub.coverStatus = 500;
  assert.equal((await run()).errors.length, 1);
  assert.equal((await stored('a')).cover, null);

  hub.coverStatus = 200;
  assert.deepEqual((await run()).errors, []);
  assert.deepEqual(await files('covers'), [(await stored('a')).cover.file]);
  // The key goes to the API only.
  assert.ok(hub.requests.every((r) => !r.pathname.startsWith('/blog-media/') || !r.authorization));

  hub.posts = [];
  hub.removed = ['a'];
  await run();
  assert.deepEqual(await files('covers'), []);
});

test('sync: a cover from another host is refused', async () => {
  hub.posts = [hubPost('a', { cover: { url: 'https://elsewhere.test/c.png' } })];
  assert.match((await run()).errors[0], /not hosted on the hub/);
});

test('sync: overlapping runs and a lock left by a dead process are handled', async () => {
  hub.posts = [hubPost('a')];
  const results = await Promise.all([run(), run(), run()]);
  assert.deepEqual(results.map((result) => result.updated), [1, 0, 0]);
  assert.deepEqual((await readdir(dir)).sort(), ['covers', 'posts', 'rebuild']);

  await writeFile(path.join(dir, '.lock'), '999999999');
  assert.deepEqual((await run()).errors, []);
});

async function withServer(env, work) {
  const lines = [];
  const log = { log: (line) => lines.push(line), error: (line) => lines.push(line) };
  const server = createBlogServer(env, { fetchImpl: hub.fetch, log });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await work(`http://127.0.0.1:${server.address().port}/api/blog-hub/sync`, lines);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function signed(body = BODY, key = KEY) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const secret = createHash('sha256').update(key).digest('hex');
  const signature = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return {
    method: 'POST',
    body,
    headers: { 'X-Blog-Timestamp': timestamp, 'X-Blog-Signature': `v1=${signature}` },
  };
}

test('endpoint: 503 without a key, 405, 404, 401 and 413', async () => {
  await withServer({ BLOG_CONTENT_DIR: dir }, async (url) => {
    assert.equal((await fetch(url, signed())).status, 503);
  });
  await withServer({ BLOG_CONTENT_DIR: dir, BLOG_HUB_KEY: KEY, BLOG_HUB_URL: HUB }, async (url) => {
    assert.equal((await fetch(url)).status, 405);
    assert.equal((await fetch(`${url}/`, signed())).status, 404);
    assert.equal((await fetch(url, { method: 'POST', body: BODY })).status, 401);
    assert.equal((await fetch(url, signed(BODY, 'another-key'))).status, 401);
    assert.equal((await fetch(url, signed('x'.repeat(70_000)))).status, 413);
    assert.ok(!(await hasFlag()));
  });
});

test('endpoint: 200 only when everything worked, 500 with a reason otherwise', async () => {
  const env = { BLOG_CONTENT_DIR: dir, BLOG_HUB_KEY: KEY, BLOG_HUB_URL: HUB };
  await withServer(env, async (url, lines) => {
    hub.posts = [hubPost('a')];
    const good = await fetch(url, signed());
    assert.equal(good.status, 200);
    assert.deepEqual(await good.json(), { ok: true, updated: 1, removed: 0 });

    hub.posts = [hubPost('b', { broken: true })];
    const bad = await fetch(url, signed());
    assert.equal(bad.status, 500);
    assert.match((await bad.json()).error, /post-b: hub answered 500/);
    assert.ok(!lines.join('\n').includes(KEY));
  });
});
