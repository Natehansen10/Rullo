import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The app, and the phone remote as a small page of its own.
    rollupOptions: { input: { main: 'index.html', remote: 'remote.html' } },
  },
})
