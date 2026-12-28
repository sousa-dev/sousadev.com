/**
 * Runs by hand the same sync a hub ping runs, including the rebuild flag.
 * Needs BLOG_HUB_KEY and BLOG_CONTENT_DIR in the environment; README.md has the
 * command for the server.
 */
import { DEFAULT_HUB_URL, syncBlog } from '../server/blog-sync.mjs';
import { readArticles } from './article-frontmatter.mjs';

const { BLOG_HUB_KEY: key, BLOG_CONTENT_DIR: dir, BLOG_HUB_URL: hubUrl } = process.env;
if (!key || !dir) {
  console.error('Set BLOG_HUB_KEY and BLOG_CONTENT_DIR (a directory outside this repository).');
  process.exit(1);
}
const ownSlugs = (await readArticles(process.cwd())).map((article) => article.slug);
const { updated, removed, errors } = await syncBlog({
  key: key.trim(),
  dir,
  hubUrl: hubUrl || DEFAULT_HUB_URL,
  ownSlugs,
});
console.log(`Blog sync: ${updated} updated, ${removed} removed, ${errors.length} error(s)`);
for (const error of errors) console.error(`  - ${error}`);
if (errors.length > 0) process.exit(1);
