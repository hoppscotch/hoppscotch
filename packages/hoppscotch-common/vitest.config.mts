import { defineConfig } from "vitest/config"
import { createRequire } from "module"
import * as path from "path"
import Icons from "unplugin-icons/vite"
import { FileSystemIconLoader } from "unplugin-icons/loaders"
import Vue from "@vitejs/plugin-vue"

const require = createRequire(import.meta.url)

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: "./src/setupTests.ts",
  },
  resolve: {
    alias: {
      "vuedraggable-es": require.resolve("vuedraggable-es/dist/index.es.js"),
      "~": path.resolve(__dirname, "../hoppscotch-common/src"),
      "@composables": path.resolve(
        __dirname,
        "../hoppscotch-common/src/composables"
      ),
      "@components": path.resolve(
        __dirname,
        "../hoppscotch-common/src/components"
      ),
      "@helpers": path.resolve(__dirname, "../hoppscotch-common/src/helpers"),
      "@modules": path.resolve(__dirname, "../hoppscotch-common/src/modules"),
      "@workers": path.resolve(__dirname, "../hoppscotch-common/src/workers"),
      "@functional": path.resolve(
        __dirname,
        "../hoppscotch-common/src/helpers/functional"
      ),
    },
  },
  plugins: [
    Vue(),
    Icons({
      compiler: "vue3",
      customCollections: {
        hopp: FileSystemIconLoader("../hoppscotch-common/assets/icons"),
        auth: FileSystemIconLoader("../hoppscotch-common/assets/icons/auth"),
        brands: FileSystemIconLoader(
          "../hoppscotch-common/assets/icons/brands"
        ),
      },
    }) as any,
  ],
})
