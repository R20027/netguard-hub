import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'

// Plugin SRI (Subresource Integrity) otomatis: menambahkan hash SHA-384 ke script & CSS lokal saat build produksi
function sriPlugin() {
  return {
    name: 'vite-sri-sha384',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx?.bundle) return html
        const hashFor = (href) => {
          const clean = href.replace(/^\.?\//, '')
          const chunk = ctx.bundle[clean]
          if (!chunk) return null
          const content = chunk.type === 'asset' ? chunk.source : chunk.code
          if (!content) return null
          const digest = createHash('sha384').update(content).digest('base64')
          return `sha384-${digest}`
        }

        return html
          .replace(/<script([^>]*?)src="([^"]+)"([^>]*)>/g, (match, pre, src, post) => {
            if (match.includes('integrity=')) return match
            const integrity = hashFor(src)
            if (!integrity) return match
            return `<script${pre}src="${src}" integrity="${integrity}"${post}>`
          })
          .replace(/<link([^>]*?)href="([^"]+\.css)"([^>]*)>/g, (match, pre, href, post) => {
            if (match.includes('integrity=')) return match
            const integrity = hashFor(href)
            if (!integrity) return match
            return `<link${pre}href="${href}" integrity="${integrity}"${post}>`
          })
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), sriPlugin()],
  base: './', // Mendukung deploy di root server, subfolder, maupun GitHub Pages (https://<user>.github.io/<repo>/)
  server: {
    host: '0.0.0.0', // Memungkinkan akses dari semua perangkat dalam 1 jaringan LAN / Wi-Fi lokal
    port: 5173,
    strictPort: true,
    allowedHosts: true, // Izinkan akses via domain guardhub.com maupun IP LAN
  },
})
