import { build } from "esbuild";
await build({
  entryPoints: ["src/browser.ts"],
  outfile: "dist/browser.js",
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "chrome120",
  minify: true,
});
