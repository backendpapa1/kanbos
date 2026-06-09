import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { join } from 'path'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../daemon/dist/public',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:7847',
      '/ws': { target: 'ws://localhost:7847', ws: true },
    },
  },
})
