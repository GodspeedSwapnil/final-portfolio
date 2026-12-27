import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = '127.0.0.1:8000'
const proxy = {
  '/api': { target: `http://${backend}` },
  '/ws': { target: `ws://${backend}`, ws: true },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // resume.json is bundled from ../backend/data, so the dev server must be allowed to read it.
  server: { proxy, fs: { allow: ['..'] } },
  preview: { proxy },
})
