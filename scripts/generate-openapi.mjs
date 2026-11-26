import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";

const rootDir = process.cwd();
const vite = await createServer({
  root: rootDir,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
  resolve: {
    alias: {
      "@dropnote/contracts": resolve(rootDir, "packages/contracts/src/index.ts"),
    },
  },
});

try {
  const mod = await vite.ssrLoadModule("/packages/contracts/src/openapi/buildOpenApiDocument.ts");
  const spec = mod.buildOpenApiDocument();
  const outPath = resolve(rootDir, "docs/openapi.json");
  mkdirSync(resolve(rootDir, "docs"), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(spec, null, 2)}\n`, "utf8");
  console.log(`Wrote OpenAPI 3.1 spec (${Object.keys(spec.paths).length} paths) to ${outPath}`);
} finally {
  await vite.close();
}
