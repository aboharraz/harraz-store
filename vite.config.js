import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// The Django API is same-origin by design (its settings intentionally do
// not enable CORS). In dev/preview the storefront proxies /api to the
// local Django dev server so session cookies + CSRF work exactly as in
// production (where the storefront is served on the API's origin).
const apiProxy = { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false } }
export default defineConfig({
  plugins: [react()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-three', test: /node_modules\/three\//, priority: 30 },
            { name: (id) => { let h=0; for(let i=0;i<id.length;i++) h=(h*31+id.charCodeAt(i))>>>0; return 'vendor-' + (h % 8) }, test: /node_modules\//, priority: 20 },
            { name: 'app', test: /src\//, priority: 10, maxSize: 80000 },
          ],
        },
      },
    },
  },
})
