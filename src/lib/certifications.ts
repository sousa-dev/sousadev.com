import data from '../content/certifications.json';

/**
 * The public registry behind the Sousa Dev Certified badge.
 *
 * One record per certificate in `src/content/certifications.json`. Adding a
 * record and pushing is what issues a certificate: the build then creates its
 * page at `/verify/<id>` (and `/pt/verify/<id>`) and its badge at
 * `/verify/<id>/badge.svg`. A badge is only ever valid for the system and the
 * domain its record names, which is what makes a copied badge worthless.
 *
 * Never add a record for a system that has not passed the audit, and never
 * reuse or delete an ID: revoke a certificate by setting `status` to
 * `revoked`, so its page keeps answering and says so.
 */
export type CertificateStatus = 'valid' | 'revoked';

export interface Certificate {
  /** `SD-<year>-<four letters or digits>`, upper case, unique, never reused. */
  id: string;
  /** Name of the certified system, as the client presents it. */
  system: string;
  /** Domain the certificate was issued for, without protocol or path. */
  domain: string;
  /** Date the system passed the quality gate, `YYYY-MM-DD`. */
  issued: string;
  status: CertificateStatus;
}

/** Shared with scripts/check-content.mjs and the lookup on the verify page. */
export const CERTIFICATE_ID_PATTERN = '^SD-\\d{4}-[A-Z0-9]{4}$';

export const certificates = data as Certificate[];

/** Lower-case form used in URLs: `/verify/sd-2026-7k3f`. */
export function certificateSlug(id: string): string {
  return id.toLowerCase();
}
