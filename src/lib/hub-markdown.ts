import { hastToHtml, markdownToHast } from 'satteri';
import { satteriCreateHighlightFn } from '@astrojs/markdown-satteri';

/**
 * Markdown from the blog hub to safe HTML, with the parser and highlighter Astro
 * uses. The theme is one whose comments are readable on our code background. Astro keeps raw HTML; here it is dropped, and
 * only the elements and attributes below get through.
 */

const ATTRIBUTES: Record<string, string[]> = {
  a: ['href', 'title', 'id', 'ariaLabel', 'ariaDescribedBy'],
  img: ['src', 'alt', 'title'],
  th: ['style'],
  td: ['style'],
  ol: ['start'],
  li: ['id'],
  h2: ['id', 'className'],
  section: ['className'],
};
const PLAIN = [
  'p', 'br', 'hr', 'em', 'strong', 'del', 'code', 'pre', 'blockquote', 'ul', 'sup',
  'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr',
];
const ALLOWED = new Set([...Object.keys(ATTRIBUTES), ...PLAIN]);
const ALIGNMENT = /^text-align: (left|center|right)$/;
const SCHEMES = new Set(['http', 'https', 'mailto']);
/** Ids already on every article page. */
const PAGE_IDS = ['main', 'proposal', 'related-heading'];

/** http, https, mailto and relative links. Browsers ignore control characters in a URL. */
export function isSafeUrl(url: unknown, schemes = SCHEMES): boolean {
  if (typeof url !== 'string') return false;
  const compact = url.replace(/[\u0000-\u0020\u007f-\u00a0]/g, '');
  const scheme = compact.match(/^([^/?#:]*):/)?.[1];
  return scheme === undefined || schemes.has(scheme.toLowerCase());
}
const IMAGE_SCHEMES = new Set(['http', 'https']);

type Node = any;

const textOf = (node: Node): string =>
  node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join('');

let highlighter: Promise<any> | undefined;

async function highlight(pre: Node): Promise<Node> {
  const code = pre.children.find((child: Node) => child.tagName === 'code');
  const lang = code?.data?.lang;
  // An unknown language is rendered as plain text by the highlighter.
  highlighter ??= satteriCreateHighlightFn('shiki', { theme: 'github-dark-default' } as any);
  const run = await highlighter;
  const block = await run(textOf(pre).replace(/\n$/, ''), typeof lang === 'string' && lang ? lang : 'plaintext');
  // The article's own code block colours, not the theme's.
  delete block.properties.style;
  return block;
}

export async function renderHubMarkdown(markdown: string): Promise<string> {
  const usedIds = new Set(PAGE_IDS);
  const headingId = (text: string) => {
    const base = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
    let id = base;
    for (let n = 1; usedIds.has(id); n += 1) id = `${base}-${n}`;
    usedIds.add(id);
    return id;
  };

  const cleanAll = async (nodes: Node[] = []) => (await Promise.all(nodes.map(clean))).flat();

  /** The node, its children when only the wrapper is refused, or nothing. */
  async function clean(node: Node): Promise<Node[]> {
    if (node.type === 'text') return [{ type: 'text', value: node.value }];
    if (node.type !== 'element') return []; // Raw HTML and comments.
    // Task list boxes are not controls here, and an unlabelled input is an accessibility error.
    if (node.tagName === 'input') return [{ type: 'text', value: node.properties?.checked ? '☑' : '☐' }];
    if (node.tagName === 'pre') return [await highlight(node)];

    // The page already has its h1.
    const tagName = node.tagName === 'h1' ? 'h2' : node.tagName;
    if (!ALLOWED.has(tagName)) return cleanAll(node.children);

    const source = node.properties ?? {};
    const properties: Record<string, unknown> = {};
    for (const name of ATTRIBUTES[tagName] ?? []) {
      if (source[name] !== undefined && source[name] !== null) properties[name] = source[name];
    }
    if (properties.style !== undefined && !ALIGNMENT.test(String(properties.style))) delete properties.style;
    if (/^h[2-6]$/.test(tagName) && !properties.id) properties.id = headingId(textOf(node));

    if (tagName === 'img') {
      if (!isSafeUrl(source.src, IMAGE_SCHEMES)) return [];
      return [{ type: 'element', tagName, properties: { ...properties, loading: 'lazy', decoding: 'async' }, children: [] }];
    }
    const children = await cleanAll(node.children);
    if (tagName === 'a' && !isSafeUrl(source.href)) return children;

    const element = { type: 'element', tagName, properties, children };
    if (tagName !== 'table') return [element];
    // Wide tables scroll inside their own box, reachable by keyboard.
    return [{ type: 'element', tagName: 'div', properties: { className: ['table-scroll'], tabIndex: 0 }, children: [element] }];
  }

  // Punctuation stays as the author wrote it.
  const tree: Node = markdownToHast(markdown, { features: { gfm: true, smartPunctuation: false } });
  return hastToHtml({ type: 'root', children: await cleanAll(tree.children) } as any);
}
