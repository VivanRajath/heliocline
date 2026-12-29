import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // three + R3F live in the lazily loaded scene chunk; its size is expected.
  build: { chunkSizeWarningLimit: 1400 },
})
