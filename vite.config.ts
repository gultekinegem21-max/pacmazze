import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'PACMAZZE',
          short_name: 'PACMAZZE',
          description:
            'An immersive arcade Pac-Man maze adventure game with 1,155 unlockable characters, themes, keys, PAC coins, and a center exit portal.',
          theme_color: '#09090b',
          background_color: '#09090b',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['games', 'arcade'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/PACMAZZE.html'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'generate-standalone-game-html',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const indexPath = path.join(distDir, 'index.html');
          if (!fs.existsSync(indexPath)) {
            return;
          }
          let html = fs.readFileSync(indexPath, 'utf-8');

          // Remove manifest, apple-touch-icon, & PWA service worker registration in standalone file
          html = html.replace(/<link[^>]*rel=["']manifest["'][^>]*>/gi, '');
          html = html.replace(/<link[^>]*rel=["']apple-touch-icon["'][^>]*>/gi, '');
          html = html.replace(/<script[^>]*id=["']vite-plugin-pwa:register-sw["'][^>]*><\/script>/gi, '');

          // Inline SVG favicon if present
          const svgIconPath = path.join(distDir, 'icon.svg');
          if (fs.existsSync(svgIconPath)) {
            const svgB64 = fs.readFileSync(svgIconPath).toString('base64');
            html = html.replace(
              /<link[^>]*href=["']\/icon\.svg["'][^>]*>/gi,
              `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${svgB64}" />`
            );
          }

          // Inline stylesheets
          html = html.replace(
            /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["'](\/[^"']+)["'][^>]*>/gi,
            (match, href: string) => {
              const assetPath = path.join(distDir, href.replace(/^\//, ''));
              if (fs.existsSync(assetPath)) {
                const css = fs.readFileSync(assetPath, 'utf-8');
                return `<style>${css}</style>`;
              }
              return match;
            }
          );

          // Extract bundled module scripts and place inline before </body>
          const inlinedScripts: string[] = [];
          html = html.replace(
            /<script\s+[^>]*type=["']module["'][^>]*src=["'](\/[^"']+)["'][^>]*><\/script>/gi,
            (match, src: string) => {
              const assetPath = path.join(distDir, src.replace(/^\//, ''));
              if (fs.existsSync(assetPath)) {
                const js = fs.readFileSync(assetPath, 'utf-8').replace(/<\/script/gi, '<\\/script');
                inlinedScripts.push(`<script type="module">${js}</script>`);
                return '';
              }
              return match;
            }
          );

          if (inlinedScripts.length > 0) {
            html = html.replace('</body>', () => `${inlinedScripts.join('\n')}\n  </body>`);
          }

          fs.writeFileSync(path.join(distDir, 'PACMAZZE.html'), html, 'utf-8');
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
