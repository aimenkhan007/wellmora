// Vercel serverless function for the Wellmora API. /vercel.json rewrites every path here.
// The bundle is built by `pnpm --filter @wellmora/api vercel-build` (apps/api/scripts/build-vercel.mjs).
export { default } from '../apps/api/dist/vercel.mjs';
