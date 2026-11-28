import { useTranslations, type Locale } from './i18n';
import { path, absolute, SITE_URL } from './routes';

/**
 * AI coding tools the audit page names as examples of where a system may have
 * come from. Product names, so they are never translated and live here rather
 * than in the dictionaries. Naming a tool is a description of the visitor's
 * situation, not a claim of partnership: no logos, and no "certified" wording.
 */
export const AUDIT_TOOLS = [
  'Lovable',
  'Bolt',
  'Cursor',
  'Replit',
  'v0',
  'Claude Code',
  'GitHub Copilot',
] as const;

/**
 * Online booking page for the first call (a Cal.com or Calendly link, for
 * example). While it is null the page offers the request form and the direct
 * contact channels; set it and a "Book a call" button appears beside them.
 */
export const AUDIT_BOOKING_URL: string | null = null;

/**
 * Service and FAQPage nodes for the audit landing page, built from the same
 * dictionary copy the page renders, so the structured data cannot drift from
 * what a visitor reads.
 */
export function auditStructuredData(locale: Locale): Record<string, unknown>[] {
  const t = useTranslations(locale);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Service',
      name: t.nav.audit,
      serviceType: t.audit.eyebrow,
      description: t.seo.audit.description,
      url: absolute(path(locale, 'audit')),
      inLanguage: t.meta.htmlLang,
      provider: { '@type': 'Organization', name: 'Sousa Dev', url: SITE_URL },
      areaServed: 'Worldwide',
      availableLanguage: ['en', 'pt'],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      inLanguage: t.meta.htmlLang,
      mainEntity: t.audit.faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ];
}
