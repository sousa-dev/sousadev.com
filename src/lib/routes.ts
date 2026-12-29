import { DEFAULT_LOCALE, type Locale } from './i18n';

/**
 * Stable route keys. Adding a page means adding a key here and a page file in
 * both `src/pages/` and `src/pages/pt/`, so the language switch can always
 * resolve the equivalent route.
 */
export const ROUTES = {
  home: '',
  services: 'services',
  process: 'process',
  products: 'products',
  about: 'about',
  blog: 'blog',
  audit: 'vibe-code-audit',
  verify: 'verify',
  contact: 'contact',
  privacy: 'privacy',
} as const;

export type RouteKey = keyof typeof ROUTES;

/**
 * Trailing-slash policy: never, except the site root `/`. Applied here so
 * links, canonicals, hreflang and the sitemap cannot drift apart.
 */
export function path(locale: Locale, key: RouteKey, hash?: string): string {
  const segment = ROUTES[key];
  const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
  const base = segment ? `${prefix}/${segment}` : prefix || '/';
  return hash ? `${base}#${hash}` : base;
}

/** `/verify/sd-2026-7k3f` or `/pt/verify/sd-2026-7k3f`. */
export function certificatePath(locale: Locale, slug: string): string {
  return `${path(locale, 'verify')}/${slug}`;
}

/** `/blog/my-article` or `/pt/blog/o-meu-artigo`. */
export function articlePath(locale: Locale, slug: string): string {
  return `${path(locale, 'blog')}/${slug}`;
}

/** RSS feed of one language: `/rss.xml` or `/pt/rss.xml`. */
export function feedPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? '/rss.xml' : `/${locale}/rss.xml`;
}

export const SITE_URL = 'https://sousadev.com';

export function absolute(pathname: string): string {
  return `${SITE_URL}${pathname === '/' ? '/' : pathname}`;
}

export const LOGO_URL = absolute('/logo/horizontal-two-tone-on-dark.svg');

/**
 * Main navigation, used by the desktop nav and the mobile panel. The blog is
 * deliberately not here: it is reachable from the footer, which keeps the top
 * bar focused on what a buyer is deciding between.
 */
export const NAV_KEYS = ['services', 'process', 'products', 'about'] as const satisfies readonly RouteKey[];

/**
 * Company column in the footer, where the blog does appear. The vibe code
 * audit is a campaign landing page: it is linked here and reached from outside
 * the site, and stays out of the top bar.
 */
export const FOOTER_KEYS = ['services', 'audit', 'process', 'about', 'blog'] as const satisfies readonly RouteKey[];
