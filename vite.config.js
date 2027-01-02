import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // V7 · F9: fecha y hora de compilación, para mostrar la versión publicada en el panel
  define: {
    __APP_BUILD__: JSON.stringify(new Date().toISOString()),
  },
})
