import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const dominiosNgrok = ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.io']
const destinoBackend = process.env.BACKEND_URL || process.env.VITE_PROXY_TARGET || 'http://localhost:5000'

const proxy = {
  '/api': {
    target: destinoBackend,
    changeOrigin: true,
  },
  '/uploads': {
    target: destinoBackend,
    changeOrigin: true,
  },
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    host: true,
    allowedHosts: dominiosNgrok,
    proxy,
  },
  preview: {
    host: true,
    allowedHosts: dominiosNgrok,
    proxy,
  },
})