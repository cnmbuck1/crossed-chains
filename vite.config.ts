import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html, so the prototype can be opened anywhere or published as a single page.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { target: 'es2020' },
});
