import { handleHintFromEnv } from '../server/hintHandler.js';

/** Vercel function: POST /api/hint. All logic lives in server/hintHandler.ts. */
export function POST(request: Request): Promise<Response> {
  return handleHintFromEnv(request);
}
