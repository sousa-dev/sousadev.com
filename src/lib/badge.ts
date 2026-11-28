import { readFileSync } from 'node:fs';
import path from 'node:path';
import markRaw from '../../public/logo/mark-two-tone-on-dark.svg?raw';
import { wordmarkMarkup } from './logo';
import { useTranslations, type Locale } from './i18n';

/**
 * The Sousa Dev Certified badge, drawn once here and used three ways: inline on
 * the audit page as a specimen, inline on a certificate page, and as the
 * standalone `/verify/<id>/badge.svg` a certified client embeds.
 *
 * It is a certification seal, not an advert: a ringed emblem around the
 * supplied two-tone mark with a verified tick, the supplied outlined wordmark
 * (nothing is retyped), the word Certified, the three things the audit stands
 * for, the date of certification, and the certificate ID with the address
 * where it can be checked. It says
 * nothing about how the software was written, because the same gate applies to
 * any system. Colours and faces are the brand kit's: Ink, Graphite, Green,
 * Signal and Paper, the display face and the mono face.
 */
export const BADGE_WIDTH = 480;
export const BADGE_HEIGHT = 160;

/** Shown on the specimen. Deliberately not a possible certificate ID or date. */
export const BADGE_SPECIMEN_ID = 'SD-0000-XXXX';
export const BADGE_SPECIMEN_DATE = 'YYYY-MM-DD';

const mark = markRaw
  .replace(/<metadata>[\s\S]*?<\/metadata>/, '')
  .replace(/^[\s\S]*?<svg[^>]*>/, '')
  .replace(/<\/svg>\s*$/, '')
  .trim();

const escapeXml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] as string);

/**
 * A standalone SVG is shown through <img>, where the page's fonts do not
 * apply, so that variant carries the two faces itself.
 */
function embeddedFonts(): string {
  const font = (pkg: string, file: string) =>
    readFileSync(path.join(process.cwd(), 'node_modules', '@fontsource', pkg, 'files', file)).toString('base64');
  const display = font('space-grotesk', 'space-grotesk-latin-500-normal.woff2');
  const mono = font('ibm-plex-mono', 'ibm-plex-mono-latin-400-normal.woff2');
  return (
    '<style>' +
    `@font-face{font-family:'Space Grotesk';font-weight:500;src:url(data:font/woff2;base64,${display}) format('woff2')}` +
    `@font-face{font-family:'IBM Plex Mono';font-weight:400;src:url(data:font/woff2;base64,${mono}) format('woff2')}` +
    '</style>'
  );
}

/**
 * Everything inside the <svg> element. `issued` is the certificate's date as
 * `YYYY-MM-DD`: it is printed on the badge because a certificate describes the
 * system as it was audited, and the system may have changed since.
 */
export function badgeBody(locale: Locale, id: string, issued: string): string {
  const t = useTranslations(locale);
  const mono = `font-family="'IBM Plex Mono',ui-monospace,monospace"`;
  const small = `${mono} font-size="10" letter-spacing="1.2"`;
  const ring = `${mono} font-size="8" letter-spacing="1.6" fill="#8FA3A8" text-anchor="middle"`;
  // Seal centre. The ring text runs clockwise over the top and left to right
  // along the bottom, on two arcs sized so both sit in the same band.
  const cx = 80;
  const cy = 80;
  const top = 41.5;
  const bottom = 47;
  // Unique per badge so two badges on one page never share a path id.
  const uid = `sd-seal-${locale}-${id.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const right = BADGE_WIDTH - 22;
  return [
    `<rect x="0.5" y="0.5" width="${BADGE_WIDTH - 1}" height="${BADGE_HEIGHT - 1}" rx="14" fill="#0A1014" stroke="#2A3439"/>`,
    // Seal: Green outer ring, ring text, inner plate with the supplied mark.
    `<circle cx="${cx}" cy="${cy}" r="58" fill="#111A1E" stroke="#0FA347" stroke-width="1.5"/>`,
    `<circle cx="${cx}" cy="${cy}" r="53.5" fill="none" stroke="#2A3439" stroke-dasharray="1 3"/>`,
    `<path id="${uid}-a" fill="none" d="M${cx - top} ${cy}a${top} ${top} 0 0 1 ${2 * top} 0"/>`,
    `<path id="${uid}-b" fill="none" d="M${cx - bottom} ${cy}a${bottom} ${bottom} 0 0 0 ${2 * bottom} 0"/>`,
    `<text ${ring}><textPath href="#${uid}-a" startOffset="50%">${escapeXml(t.badge.ringTop)}</textPath></text>`,
    `<text ${ring}><textPath href="#${uid}-b" startOffset="50%">${escapeXml(t.badge.ringBottom)}</textPath></text>`,
    `<circle cx="${cx - 44.25}" cy="${cy}" r="1.3" fill="#0FA347"/>`,
    `<circle cx="${cx + 44.25}" cy="${cy}" r="1.3" fill="#0FA347"/>`,
    `<circle cx="${cx}" cy="${cy}" r="35" fill="#0A1014" stroke="#1E272C"/>`,
    `<g transform="translate(${cx - 21} ${cy - 21}) scale(0.35)">${mark}</g>`,
    // Verified tick, set on the outer ring clear of the ring text.
    `<circle cx="${cx + 43.5}" cy="${cy + 43.5}" r="10.5" fill="#0FA347" stroke="#0A1014" stroke-width="3"/>`,
    `<path d="M${cx + 39} ${cy + 43.8}l3.1 3.1l5.7-6.2" fill="none" stroke="#0A1014" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    // The supplied wordmark outlines, scaled to a 12px cap height.
    `<g transform="translate(162 26) scale(0.343) translate(-164 -50)">${wordmarkMarkup}</g>`,
    `<text x="${right}" y="37" text-anchor="end" ${small} fill="#8FA3A8">${escapeXml(t.badge.issued)} <tspan fill="#F6F8F7">${escapeXml(issued)}</tspan></text>`,
    `<text x="160" y="84" font-family="'Space Grotesk',sans-serif" font-weight="500" font-size="32" letter-spacing="1.2" fill="#F6F8F7">${escapeXml(t.badge.title)}</text>`,
    `<text x="162" y="105" ${small} fill="#AFBDBE">${escapeXml(t.badge.checks)}</text>`,
    `<line x1="162" y1="121" x2="${right}" y2="121" stroke="#1E272C"/>`,
    `<text x="162" y="141" ${small} fill="#37D97A">ID ${escapeXml(id)}</text>`,
    `<text x="${right}" y="141" text-anchor="end" ${small} fill="#8FA3A8">SOUSADEV.COM/VERIFY</text>`,
  ].join('');
}

/** The standalone file served at `/verify/<id>/badge.svg`. */
export function badgeFile(locale: Locale, id: string, issued: string): string {
  const t = useTranslations(locale);
  const title = escapeXml(t.badge.alt.replace('{id}', id).replace('{date}', issued));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BADGE_WIDTH} ${BADGE_HEIGHT}" width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" role="img" aria-label="${title}">` +
    `<title>${title}</title>${embeddedFonts()}${badgeBody(locale, id, issued)}</svg>`
  );
}
