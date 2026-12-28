import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'silence-gramjs-debug-alert',
      transform(code, id) {
        if (id.includes('telegram') && code.includes('Missing MTProto Entity')) {
          return code.replace(
            /alert\(`Missing MTProto Entity:[^`]*`\)/g,
            'void 0'
          );
        }
        return null;
      },
    },
    react(),
    nodePolyfills({
      include: [
        'buffer',
        'crypto',
        'events',
        'os',
        'path',
        'process',
        'stream',
        'string_decoder',
        'util',
        'assert',
        'constants',
      ],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
  ],
  resolve: {
    alias: {
      fs: resolve(__dirname, 'src/shims/empty.ts'),
      net: resolve(__dirname, 'src/shims/empty.ts'),
      tls: resolve(__dirname, 'src/shims/empty.ts'),
      'node-localstorage': resolve(__dirname, 'src/shims/empty.ts'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'popup.html'),
        background: resolve(__dirname, 'src/background.ts'),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background') return 'background.js';
          return 'assets/[name].js';
        },
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name].[ext]',
      },
    },
  },
});
