/**
 * Copies this site's posts from the SousaDev blog hub into a directory that the
 * Astro build reads (src/lib/hub.ts). No dependencies.
 * Spec: https://api.sousadev.com/api/v1/blog/guide/ (Part 1).
 *
 *   <dir>/posts/<hub id>.json   one file per post, scheduled ones included
 *   <dir>/covers/<hash>.<ext>   cover images, named by content
 *   <dir>/rebuild               flag watched by deploy/sousadev-blog-rebuild.path
 *
 * Nothing here decides whether a post is visible: the build does, by date.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_HUB_URL = 'https://api.sousadev.com';
const TIMEOUT_MS = 15_000;
const MAX_SKEW_SECONDS = 300;
const MAX_COVER_BYTES = 10 * 1024 * 1024;
const LOCK_WAIT_MS = 30_000;
const LOCK_STALE_MS = 5 * 60_000;

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const SLUG = /^[A-Za-z0-9_-]{1,200}$/;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** True when one of the listed signatures was made with this site's key. */
export function pingIsValid(key, timestamp, signatures, rawBody, now = Date.now()) {
  if (!key || !/^\d{1,12}$/.test(timestamp ?? '')) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  const digest = createHmac('sha256', sha256(key)).update(`${timestamp}.`).update(rawBody).digest('hex');
  const expected = Buffer.from(`v1=${digest}`);
  return (signatures ?? '').split(',').some((signature) => {
    const given = Buffer.from(signature.trim());
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

async function writeAtomic(file, content) {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Asks systemd for a build. Written after the posts, so the build sees them. */
export async function requestRebuild(dir) {
  await mkdir(dir, { recursive: true });
  await writeAtomic(path.join(dir, 'rebuild'), `${new Date().toISOString()}\n`);
}

function isAlive(pid) {
  // Our own pid can only be left over from an earlier run: runs in this process
  // are already queued by syncBlog.
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/** Lock file shared by the service and a sync run by hand. */
async function withLock(dir, work) {
  const file = path.join(dir, '.lock');
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const handle = await open(file, 'wx');
      await handle.writeFile(String(process.pid));
      await handle.close();
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const info = await stat(file).catch(() => null);
    if (!info) continue;
    const age = Date.now() - info.mtimeMs;
    const pid = Number(await readFile(file, 'utf8').catch(() => ''));
    // A file this young may not have its pid yet.
    if (age > LOCK_STALE_MS || (age > 2_000 && !isAlive(pid))) {
      await rm(file, { force: true });
      continue;
    }
    if (Date.now() > deadline) throw new Error('another sync is still running');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  try {
    return await work(() => utimes(file, new Date(), new Date()).catch(() => {}));
  } finally {
    await rm(file, { force: true });
  }
}

/** Every stored post by hub id. An unreadable file counts as absent, so it is fetched again. */
async function readStore(dir) {
  const posts = new Map();
  for (const name of await readdir(path.join(dir, 'posts'))) {
    if (!name.endsWith('.json')) continue;
    try {
      const post = JSON.parse(await readFile(path.join(dir, 'posts', name), 'utf8'));
      if (`${post.hub_id}.json` === name) posts.set(post.hub_id, post);
    } catch {
      // Fetched again below.
    }
  }
  return posts;
}

function imageExtension(bytes) {
  const ascii = (from, to) => bytes.subarray(from, to).toString('latin1');
  if (ascii(1, 4) === 'PNG') return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(0, 4) === 'GIF8') return 'gif';
  throw new Error('cover is not a PNG, JPEG, WebP or GIF');
}

async function fetchCover(cover, { hubUrl, dir, fetchImpl }) {
  const url = new URL(cover.url, hubUrl);
  if (url.origin !== new URL(hubUrl).origin) throw new Error('cover is not hosted on the hub');
  const response = await fetchImpl(url.href, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  if (!response.ok) throw new Error(`cover answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_COVER_BYTES) throw new Error('cover is too large');
  const file = `${sha256(bytes).slice(0, 24)}.${imageExtension(bytes)}`;
  await writeAtomic(path.join(dir, 'covers', file), bytes);
  return {
    file,
    url: url.href,
    alt: String(cover.alt ?? ''),
    width: Number(cover.width) || null,
    height: Number(cover.height) || null,
  };
}

const isText = (value) => typeof value === 'string' && value.trim() !== '';

function toStored(id, data) {
  if (data?.id !== id) throw new Error('hub answered with another post');
  if (!SLUG.test(data.slug ?? '')) throw new Error('invalid slug');
  if (!isText(data.title)) throw new Error('missing title');
  if (typeof data.body_markdown !== 'string') throw new Error('missing body');
  if (Number.isNaN(Date.parse(data.publish_at))) throw new Error('invalid publish_at');
  const translations = {};
  for (const [code, text] of Object.entries(data.translations ?? {})) {
    translations[code] = {
      title: text.title,
      summary: text.summary ?? '',
      body: text.body_markdown ?? '',
      cover_alt: text.cover_alt ?? '',
    };
  }
  return {
    hub_id: id,
    revision: data.revision,
    slug: data.slug,
    language: data.language || 'en',
    title: data.title,
    summary: data.summary ?? '',
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    author: data.author_name ?? '',
    body: data.body_markdown,
    publish_at: data.publish_at,
    updated_at: data.updated_at ?? data.publish_at,
    cover: null,
    translations,
  };
}

async function sync({ key, hubUrl, dir, ownSlugs, fetchImpl }, touchLock) {
  const errors = [];
  let updated = 0;
  let removed = 0;

  const get = (pathname) =>
    fetchImpl(new URL(pathname, hubUrl).href, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });

  const response = await get('/api/v1/blog/feed/');
  if (!response.ok) throw new Error(`feed answered ${response.status}`);
  const feed = await response.json();
  if (!Array.isArray(feed?.posts) || !Array.isArray(feed?.removed)) throw new Error('feed has an unexpected shape');

  const store = await readStore(dir);
  const own = new Set(ownSlugs);
  const postFile = (id) => path.join(dir, 'posts', `${id}.json`);

  // Removed first: a new post may take the slug of a deleted one.
  for (const id of feed.removed) {
    try {
      if (!ID.test(id)) throw new Error('invalid id');
      await rm(postFile(id), { force: true });
      if (store.delete(id)) removed += 1;
    } catch (error) {
      errors.push(`remove ${String(id).slice(0, 100)}: ${error.message}`);
    }
  }

  for (const item of feed.posts) {
    const label = String(item?.slug ?? item?.id).slice(0, 100);
    try {
      await touchLock();
      if (!ID.test(item?.id ?? '')) throw new Error('invalid id');
      const local = store.get(item.id);
      if (!local || local.revision !== item.revision) {
        const detail = await get(`/api/v1/blog/feed/${item.id}/`);
        if (detail.status === 404) continue; // Just removed; the next feed says so.
        if (!detail.ok) throw new Error(`hub answered ${detail.status}`);
        const data = await detail.json();
        const post = toStored(item.id, data);
        if (own.has(post.slug)) throw new Error('slug is already used by an article of this site');
        if (data.cover?.url) {
          try {
            post.cover = await fetchCover(data.cover, { hubUrl, dir, fetchImpl });
          } catch (error) {
            // Keep the text, but with no revision so the next ping tries again.
            post.revision = null;
            errors.push(`${label}: ${error.message}`);
          }
        }
        await writeAtomic(postFile(item.id), `${JSON.stringify(post, null, 2)}\n`);
        store.set(item.id, post);
        updated += 1;
      } else if (own.has(local.slug)) {
        // The site's own article came later; the build already prefers it.
        throw new Error('slug is already used by an article of this site');
      }
    } catch (error) {
      errors.push(`${label}: ${error.message}`);
    }
  }

  const used = new Set([...store.values()].map((post) => post.cover?.file));
  for (const file of await readdir(path.join(dir, 'covers'))) {
    if (!used.has(file)) await rm(path.join(dir, 'covers', file), { force: true });
  }

  return { updated, removed, errors };
}

let queue = Promise.resolve();

/**
 * One full sync, then the rebuild flag. The flag is written even when nothing
 * changed (that is the go-live ping) or when the hub failed (posts that are
 * already here may be due). Resolves to { updated, removed, errors }.
 */
export function syncBlog({
  key,
  hubUrl = DEFAULT_HUB_URL,
  dir,
  ownSlugs = [],
  fetchImpl = fetch,
}) {
  const run = async () => {
    let result;
    try {
      await mkdir(path.join(dir, 'posts'), { recursive: true });
      await mkdir(path.join(dir, 'covers'), { recursive: true });
      result = await withLock(dir, (touchLock) => sync({ key, hubUrl, dir, ownSlugs, fetchImpl }, touchLock));
    } catch (error) {
      result = { updated: 0, removed: 0, errors: [error.message] };
    }
    try {
      await requestRebuild(dir);
    } catch (error) {
      result.errors.push(`rebuild flag: ${error.message}`);
    }
    return result;
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
