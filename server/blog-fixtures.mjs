/** A mock of the blog hub for the tests and scripts/check-hub-build.mjs. */
export const KEY = 'sd_00000000_example-key';
export const HUB = 'https://hub.test';

// 1x1 PNG.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export function hubPost(id, overrides = {}) {
  return {
    id,
    slug: `post-${id}`,
    revision: 1,
    publish_at: '2026-01-15T14:00:00Z',
    updated_at: '2026-01-10T09:12:44Z',
    language: 'en',
    title: `Title ${id}`,
    summary: `Summary ${id}.`,
    tags: ['testing'],
    author_name: '',
    body_markdown: 'Intro.\n',
    cover: null,
    images: [],
    translations: {},
    ...overrides,
  };
}

/** `posts` and `removed` can be changed between syncs; `requests` records the calls. */
export function mockHub() {
  const hub = { posts: [], removed: [], requests: [], coverStatus: 200 };
  hub.fetch = async (url, init = {}) => {
    const { pathname } = new URL(url);
    hub.requests.push({ pathname, authorization: init.headers?.Authorization });
    if (pathname.startsWith('/blog-media/')) return new Response(PNG, { status: hub.coverStatus });
    if (init.headers?.Authorization !== `Bearer ${KEY}`) return new Response('', { status: 401 });
    if (pathname === '/api/v1/blog/feed/') {
      return Response.json({
        site: 'example',
        version: 1,
        posts: hub.posts.map(({ id, slug, revision, publish_at }) => ({ id, slug, revision, publish_at })),
        removed: hub.removed,
      });
    }
    const post = hub.posts.find(({ id }) => pathname === `/api/v1/blog/feed/${id}/`);
    if (!post || post.broken === 404) return new Response('', { status: 404 });
    if (post.broken) return new Response('', { status: 500 });
    return Response.json(post);
  };
  return hub;
}
