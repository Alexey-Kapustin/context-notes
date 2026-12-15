import { crx } from '@crxjs/vite-plugin'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import manifest from '#manifest' with { type: 'json' }

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        workspace: 'workspace.html',
        clipboard: 'clipboard.html',
      },
    },
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    vue(),
    tailwindcss(),
    crx({ manifest: { ...manifest, manifest_version: 3 } }),
  ],
})
