import { defineConfig } from 'vite'

export default defineConfig({
  // Change this to your GitHub repo name if deploying to username.github.io/repo-name
  // Leave as '/' if deploying to username.github.io
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
