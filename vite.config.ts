import { readFileSync } from 'node:fs';
import { LABS, PROF_SIMS } from './src/data/labs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'kibo-offline',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = [
          ...Object.keys(bundle).filter(file => file.startsWith('assets/')),
          ...LABS.flatMap(({ id }) => [`labs/${id}.json`, `labs/${id}.ipynb`]),
          ...Object.values(PROF_SIMS).flatMap(course =>
            Object.values(course).flatMap(sims => sims.map(([id]) => `cnp3/${id}.html`))
          ),
        ];
        const worker = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `self.KIBO_FILES = ${JSON.stringify([...new Set(files)])};\n${worker}`,
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
            if (id.includes('/katex/')) return 'vendor-katex';
            if (id.includes('/lucide-react/') || id.includes('/marked/')) return 'vendor-ui';
          }
          if (id.includes('/src/simulators/')) return 'simulators';
          const chapterMatch = /\/src\/data\/([^/]+)\/chapters\/ch(\d+)\.ts/.exec(id);
          if (chapterMatch) {
            const [, courseId, num] = chapterMatch;
            return `data-${courseId}-${Math.floor(Number(num) / 4)}`;
          }
          return undefined;
        },
      },
    },
  },
});
