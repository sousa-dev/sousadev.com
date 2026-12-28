import { readFile } from 'node:fs/promises';
import type { APIRoute, GetStaticPaths } from 'astro';
import { getHubCovers } from '../../../lib/blog';

/** Copies the covers of live hub posts into dist/. A future post has no file here. */
export const getStaticPaths = (async () =>
  [...(await getHubCovers())].map(([file, source]) => ({
    params: { file },
    props: { source },
  }))) satisfies GetStaticPaths;

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

export const GET: APIRoute = async ({ params, props }) =>
  new Response(new Uint8Array(await readFile(props.source)), {
    headers: { 'Content-Type': TYPES[params.file!.split('.').pop()!] },
  });
