import stylex from "@stylexjs/unplugin/vite"
import { plugin as htmlServer } from "effect/ui/html/HtmlServerVite"
import { defineConfig } from "vite"

export default defineConfig({
  build: { outDir: "dist/client" },
  define: { BUILD_ID: JSON.stringify(Date.now().toString(36)) },
  plugins: [
    stylex(),
    htmlServer({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" })
  ]
})
