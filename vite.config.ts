import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { cloudflare } from '@cloudflare/vite-plugin'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), ...(command === 'build' ? [cloudflare()] : [])],
  server: {
    host: '0.0.0.0',
    allowedHosts: [
      'localhost',
      '127.0.0.1',
      '.trycloudflare.com',
      'kinds-growth-mem-arkansas.trycloudflare.com',
      'dept-garlic-boats-survey.trycloudflare.com',
      ...((process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS || '')
        .split(',')
        .map(host => host.trim())
        .filter(Boolean)),
    ],
    watch: {
      ignored: ['**/.wrangler/**', '**/dist/**', '**/node_modules/**'],
    },
    proxy: {
      '/api': 'http://127.0.0.1:8787',
    },
  },
}))

