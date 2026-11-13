import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Prebundle printing support even though its page is loaded through React.lazy.
  optimizeDeps: {
    include: ['react-to-print'],
  },
})
