import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The app, the phone remote as a small page of its own, and the pages a ride invite and a sent road link to.
    rollupOptions: { input: { main: 'index.html', remote: 'remote.html', with: 'with/index.html', road: 'road/index.html' } },
  },
})
