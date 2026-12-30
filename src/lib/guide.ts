import guide from '../content/guide.json';

/**
 * The free guide "Before You Launch". Its text, PDF and AI agent file are
 * generated in the vibe-code-audit-showcase repository (report/build/build.mjs)
 * and copied here; do not edit src/content/guide.json or the files in
 * public/vibe-code/before-you-launch/ by hand.
 *
 * English only, like the guide itself, so it is not in ROUTES: those promise a
 * page in both languages.
 */
export const GUIDE_PATH = '/vibe-code/before-you-launch';
export const GUIDE_PDF = `${GUIDE_PATH}/before-you-launch.pdf`;
export const GUIDE_AGENT = `${GUIDE_PATH}/ai-agent.md`;
export default guide;
