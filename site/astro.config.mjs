import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://ultimate-extensions.pages.dev',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
});
