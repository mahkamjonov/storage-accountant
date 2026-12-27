import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const apiPort = process.env.APP_PORT ?? '8787';

/** Dastur va shriftlar HTML bilan birga so'raladi: birin-ketin topilishini kutish har birida bitta borib-kelish edi. */
const preload: Plugin = {
  name: 'slotbox-preload',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const files = Object.values(bundle ?? {});
      const app = files.find((f) => f.type === 'chunk' && f.facadeModuleId?.endsWith('app-root.tsx'));
      const js = app?.type === 'chunk' ? [app.fileName, ...app.imports] : [];
      const fonts = files.map((f) => f.fileName).filter((f) => /(inter-latin-wght|commissioner-latin-full)-normal-[^/]*\.woff2$/.test(f));
      return [
        ...js.map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
        ...fonts.map((f) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: `/${f}` }, injectTo: 'head' as const })),
      ];
    },
  },
};

export default defineConfig({
  root: 'web',
  plugins: [react(), preload],
  server: {
    port: 5173,
    host: true, // telefondan bir xil Wi‑Fi tarmog'ida ochish uchun
    proxy: { '/api': `http://127.0.0.1:${apiPort}` },
    fs: { allow: ['..'] },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
