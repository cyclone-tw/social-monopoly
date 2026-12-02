import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  base: mode === 'worker' ? '/' : '/social-monopoly/',
  plugins: [react()],
}))
