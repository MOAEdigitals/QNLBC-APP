import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import {defineConfig, loadEnv} from 'vite';
import { DEFAULT_APP_URL, validateReleaseConfig } from './src/utils/releaseConfig';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const appUrl = new URL(env.VITE_PUBLIC_APP_URL || DEFAULT_APP_URL);
  const appBase = appUrl.pathname.endsWith('/') ? appUrl.pathname : appUrl.pathname + '/';
  const build = process.env.GITHUB_SHA?.slice(0, 12) || execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim();
  return {
    // GitHub Pages is hosted below /QNLBC-APP/. Capacitor loads the same
    // bundle from its own origin and needs relative asset paths.
    base: mode === 'android' ? './' : appBase,
    plugins: [react(), tailwindcss(), {
      // Online-only Bible commentaries (Marius, Dec 10: "online lang, hindi offline") stay out of the APK; the app
      // fetches them from the web app (src/features/bible/studyAssets.ts). Barnes and Darby stay bundled.
      name: 'qnlbc-online-only-commentaries',
      apply: 'build',
      closeBundle() {
        if (mode !== 'android') return;
        const list: { id: string; online: boolean }[] = JSON.parse(readFileSync(path.resolve(__dirname, 'src/features/bible/commentaries.json'), 'utf8'));
        for (const { id, online } of list) if (online) rmSync(path.resolve(__dirname, 'dist/bible/commentary', id), { recursive: true, force: true });
      },
    }, {
      name: 'qnlbc-production-security',
      apply: 'build',
      buildStart() { if (env.QNLBC_RELEASE === 'true') validateReleaseConfig(env); },
      transformIndexHtml: { order: 'post', handler(html) {
        const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
          .filter(match => match[1].trim())
          // HTML parsing normalizes CRLF before the browser checks CSP hashes.
          .map(match => `'sha256-${createHash('sha256').update(match[1].replace(/\r\n?/g, '\n')).digest('base64')}'`);
        const policy = `base-uri 'self'; object-src 'none'; form-action 'self'; script-src 'self' ${hashes.join(' ')}; worker-src 'self' blob:`;
        return html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="strict-origin-when-cross-origin">`);
      } },
    }],
    define: {
      'import.meta.env.VITE_APP_BUILD': JSON.stringify(build),
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(
        process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL || ''
      ),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
      ),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Stable SDK/framework bundles stay cached across ordinary app updates.
          manualChunks(id) {
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-core';
            if (id.includes('/node_modules/@supabase/')) return 'supabase-sdk';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify; file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
