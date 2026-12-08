import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { handleHint } from './server/hintHandler';

/**
 * Serves POST /api/hint during `npm run dev`, with the same handler the Vercel
 * function uses. Keys come from `.env.local` (server-side names, no VITE_
 * prefix, so they never reach the browser bundle). Without them it answers 503
 * and the game keeps its authored hints.
 */
function hintDevApi(env: Record<string, string>): Plugin {
  return {
    name: 'decodify-hint-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/hint', (req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', async () => {
          const request = new Request(`http://${req.headers.host ?? 'localhost'}/api/hint`, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: req.method === 'POST' ? new Uint8Array(Buffer.concat(chunks)) : undefined,
          });
          const response = await handleHint(request, {
            env: { OPENROUTER_API_KEY: env.OPENROUTER_API_KEY, OPENROUTER_MODEL: env.OPENROUTER_MODEL },
            fetch,
            now: Date.now,
          });
          res.statusCode = response.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(await response.text());
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    // Relative base keeps the build portable: Vercel, Netlify, GitHub Pages,
    // or even opening `dist/index.html` from disk all work.
    base: './',
    plugins: [hintDevApi(env)],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      open: false,
      proxy: {
        // Optional AI track: lets the browser reach a local OpenAI-compatible
        // gateway (FreeLLMAPI) without CORS. The base game never calls it.
        // Set FREELLMAPI_URL in `.env.local` to point at your gateway.
        '/llm': {
          target: env.FREELLMAPI_URL || 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/llm/, ''),
        },
      },
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
    },
  };
});
