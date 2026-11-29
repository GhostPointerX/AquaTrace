import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443', 10),
    proxy: {
      // Mirrors the production Vercel rewrites in the root vercel.json
      '/api/v1': {
        target: process.env.VITE_FASTAPI_ORIGIN || 'http://localhost:8000',
        changeOrigin: true,
      },
      '^/live(/|$)': {
        target: process.env.SHIPTRACK_DEV_ORIGIN || 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443', 10),
  },
})
