import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'pages' ? [] : [viteSingleFile()],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8765', changeOrigin: false } } },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: mode === 'pages' ? 'web-dist' : 'dist',
    ...(mode === 'pages'
      ? {
          assetsInlineLimit: 4096,
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (id.endsWith('/structureCatalog.json')) return 'structures'
              },
            },
          },
        }
      : {}),
  },
}))
