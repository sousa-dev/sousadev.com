/**
 * Prints the slugs of the hand-written articles as JSON. scripts/deploy.sh saves
 * it next to the blog receiver, which refuses a hub post that would reuse one.
 */
import { readArticles } from './article-frontmatter.mjs';

const slugs = (await readArticles(process.cwd())).map((article) => article.slug);
console.log(JSON.stringify([...new Set(slugs)]));
