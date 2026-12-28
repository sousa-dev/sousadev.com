/**
 * Receiver for the blog hub's signed pings: POST /api/blog-hub/sync. Caddy
 * proxies that one path here (deploy/Caddyfile, deploy/sousadev-blog.service).
 * No dependencies; listens on loopback only. Configuration:
 *   BLOG_HUB_KEY       this site's key; empty = feature off, every ping gets 503
 *   BLOG_HUB_URL       default https://api.sousadev.com
 *   BLOG_CONTENT_DIR   where the posts are kept (see blog-sync.mjs)
 *   PORT, HOST         default 127.0.0.1:8790
 */
import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT_HUB_URL, pingIsValid, syncBlog } from './blog-sync.mjs';

const ENDPOINT = '/api/blog-hub/sync';
const MAX_BODY = 64 * 1024;

/** Slugs of the hand-written articles, saved in the release by scripts/deploy.sh. */
async function readOwnSlugs() {
  try {
    return JSON.parse(await readFile(new URL('./own-slugs.json', import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createBlogServer(env = process.env, { fetchImpl = fetch, log = console } = {}) {
  const key = (env.BLOG_HUB_KEY ?? '').trim();
  const hubUrl = env.BLOG_HUB_URL || DEFAULT_HUB_URL;
  const dir = env.BLOG_CONTENT_DIR;

  const handle = async (req) => {
    if ((req.url ?? '/').split('?')[0] !== ENDPOINT) return [404, { error: 'not found' }];
    if (req.method !== 'POST') return [405, { error: 'use POST' }];
    if (!key) return [503, { error: 'blog hub is not configured' }];
    const body = await readBody(req);
    if (body === null) return [413, { error: 'body too large' }];
    if (!pingIsValid(key, req.headers['x-blog-timestamp'], req.headers['x-blog-signature'], body)) {
      return [401, { error: 'invalid signature' }];
    }
    if (!dir) return [500, { error: 'BLOG_CONTENT_DIR is not set' }];
    const { updated, removed, errors } = await syncBlog({
      key,
      hubUrl,
      dir,
      ownSlugs: await readOwnSlugs(),
      fetchImpl,
    });
    log.log(`blog sync: ${updated} updated, ${removed} removed, ${errors.length} error(s)`);
    for (const error of errors) log.error(`blog sync error: ${error}`);
    if (errors.length > 0) return [500, { error: errors.join('; ').slice(0, 500) }];
    return [200, { ok: true, updated, removed }];
  };

  const server = http.createServer(async (req, res) => {
    let status = 500;
    let payload = { error: 'server error' };
    try {
      [status, payload] = await handle(req);
    } catch (error) {
      if (error?.code === 'ECONNRESET') return;
      log.error(`blog server error: ${error?.message ?? error}`);
    }
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
    if (status === 405) headers.Allow = 'POST';
    if (status === 413) headers.Connection = 'close';
    res.writeHead(status, headers).end(`${JSON.stringify(payload)}\n`);
  });
  // Receiving the small body, not the sync that follows it.
  server.requestTimeout = 15_000;
  return server;
}

// /srv/sousadev/current is a symlink, so compare real paths.
const entry = process.argv[1] ? await realpath(process.argv[1]).catch(() => '') : '';
if (entry === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT ?? 8790);
  const HOST = process.env.HOST ?? '127.0.0.1';
  const server = createBlogServer();
  server.listen(PORT, HOST, () => {
    const state = process.env.BLOG_HUB_KEY ? 'on' : 'off, BLOG_HUB_KEY is empty';
    console.log(`blog hub receiver listening on ${HOST}:${PORT} (${state})`);
  });
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
