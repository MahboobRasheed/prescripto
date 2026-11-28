import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Long-lived vendor chunk = cached across deployments
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          ui: ['axios', 'react-toastify'],
        },
      },
    },
  },
})
