import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: process.env.SITE_ORIGIN ?? 'https://federico-schwindt.github.io',
  base: process.env.SITE_BASE ?? '/Cardanic.pl',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [preact({ compat: true })],
  vite: { plugins: [tailwindcss()] },
  build: { inlineStylesheets: 'auto', format: 'directory' },
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  devToolbar: { enabled: false },
});
