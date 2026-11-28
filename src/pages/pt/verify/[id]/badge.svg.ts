import type { APIRoute } from 'astro';
import { badgeFile } from '../../../../lib/badge';
import { certificates, certificateSlug, type Certificate } from '../../../../lib/certifications';

/**
 * The badge a certified client embeds, one file per valid certificate. It
 * carries the certificate's own ID and is meant to be wrapped in a link to the
 * certificate page next to it. A revoked certificate has no badge file.
 */
export function getStaticPaths() {
  return certificates
    .filter((certificate) => certificate.status === 'valid')
    .map((certificate) => ({
      params: { id: certificateSlug(certificate.id) },
      props: { certificate },
    }));
}

export const GET: APIRoute = ({ props }) => {
  const certificate = props.certificate as Certificate;
  return new Response(badgeFile('pt', certificate.id, certificate.issued), {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
};
