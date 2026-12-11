import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The Django API is same-origin by design. In dev/preview the storefront
// proxies /api to the local Django dev server so session cookies + CSRF
// work exactly as in production (where /api is rewritten to the backend).
const apiProxy = { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } }
export default defineConfig({
  plugins: [react()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  build: {
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Stable vendor chunks (FE-08): route chunks split by React.lazy;
        // three stays its own lazy chunk, loaded only by the hero.
        codeSplitting: {
          groups: [
            { name: 'vendor-three', test: /node_modules\/three\//, priority: 30 },
            { name: 'vendor-react', test: /node_modules\/(react|react-dom|scheduler)\//, priority: 25 },
            { name: 'vendor-router', test: /node_modules\/(react-router|react-router-dom|@remix-run)\//, priority: 24 },
            { name: 'vendor', test: /node_modules\//, priority: 20 },
          ],
        },
      },
    },
  },
})
