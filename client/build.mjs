// Build client standalone dengan Bun.build langsung (tanpa SDK).
//
// Hasil di client/dist/: index.html + main.js + main.css, dirujuk
// relatif dari index.html. Backend menyajikan client/dist apa
// adanya dengan fallback ke index.html. Jalankan dari root repo:
//   bun run build:client

import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const clientDir = import.meta.dir;
const outdir = join(clientDir, "dist");

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });

const result = await Bun.build({
  entrypoints: [join(clientDir, "src", "main.tsx")],
  outdir,
  target: "browser",
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: "[name].[ext]",
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

await Bun.write(
  join(outdir, "index.html"),
  Bun.file(join(clientDir, "index.html")),
);

for (const output of result.outputs) {
  console.log(`${output.path} (${output.size} bytes)`);
}
console.log(`${join(outdir, "index.html")}`);
