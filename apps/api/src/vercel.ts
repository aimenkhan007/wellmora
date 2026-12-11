/**
 * Entry point for Vercel's serverless runtime. The Express app is the request handler; there is no
 * listening server, no WebSocket signalling (VIDEO_PREVIEW=true) and no in-process scheduler
 * (RUN_JOBS=false; Vercel Cron calls /cron/daily instead). Bundled by scripts/build-vercel.mjs.
 */
import './vercel-env'; // must run first: fills in defaults before the config is read
import { createApp } from './app';
import { createQueue } from './jobs/queue';

export default createApp({ queue: createQueue() });
