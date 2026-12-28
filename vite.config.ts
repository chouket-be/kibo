import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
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
