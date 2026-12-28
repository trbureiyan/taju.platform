import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// direccion publica del sitio, para las etiquetas que exigen URL absoluta. Vercel entrega el dominio de produccion
// (el propio, cuando exista), asi que comprar un dominio no obliga a tocar codigo
const DOMINIO_VERCEL = process.env.VERCEL_PROJECT_PRODUCTION_URL
const SITIO = DOMINIO_VERCEL ? `https://${DOMINIO_VERCEL}` : 'https://taju-platform.vercel.app'

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    { name: 'sitio-publico', transformIndexHtml: (html) => html.replaceAll('%SITIO%', SITIO) },
  ],
  // los SVG de marca viven en public/brand/ en la raiz del repo, no en client/public/ (no existe) -
  // sin esto, /brand/... da 404 tanto en dev como en el build de produccion
  publicDir: '../public',
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
