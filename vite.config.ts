import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base: './'` keeps every asset address relative, so the build runs from any folder of a static host,
// such as a GitHub Pages project page.
export default defineConfig({
  plugins: [react()],
  base: './',
});
