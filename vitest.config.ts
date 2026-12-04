import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@dropnote/contracts": fileURLToPath(
        new URL("./packages/contracts/src/index.ts", import.meta.url),
      ),
      "@dropnote/app-core": fileURLToPath(
        new URL("./packages/app-core/src/index.ts", import.meta.url),
      ),
      "@dropnote/backend": fileURLToPath(
        new URL("./packages/backend/src/index.ts", import.meta.url),
      ),
      "@dropnote/ui/avatar": fileURLToPath(
        new URL("./packages/ui/src/utils/avatar.ts", import.meta.url),
      ),
      "@dropnote/ui/tokens": fileURLToPath(
        new URL("./packages/ui/src/tokens/index.ts", import.meta.url),
      ),
      "@dropnote/ui": fileURLToPath(
        new URL("./packages/ui/src/index.ts", import.meta.url),
      ),
      "@dropnote/vision-core": fileURLToPath(
        new URL("./packages/vision-core/src/index.ts", import.meta.url),
      ),
      "@dropnote/vision-web": fileURLToPath(
        new URL("./packages/vision-web/src/index.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: [
      "packages/**/__tests__/**/*.test.ts",
      "server/**/__tests__/**/*.test.ts",
      "shared/**/__tests__/**/*.test.ts",
      "app/**/__tests__/**/*.test.ts",
    ],
  },
});
