// Builds dist/ from src/: wraps the page in a full HTML document, copies the
// Ways of Working markdown, and renders one PDF per game page with Chromium.
// If Chromium can't run (e.g. missing system libraries on a self-hosted runner),
// the committed PDFs in static/pdf/ are shipped instead.
// Usage: node scripts/build.mjs [--no-pdf]
import { mkdir, readFile, writeFile, copyFile, cp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const dist = path.join(root, "dist");
const withPdf = !process.argv.includes("--no-pdf");

// Game views that get a PDF, keyed by the page's #view token.
const PDF_VIEWS = ["metr0niks", "dropfront", "dual-tech", "blackletter"];

const page = await readFile(path.join(src, "index.html"), "utf8");
const split = page.lastIndexOf("</style>") + "</style>".length;
if (split < 8) throw new Error("src/index.html must start with its <title> and <style> block");
if (/^(<{7}|>{7}) /m.test(page)) throw new Error("src/index.html has unresolved merge conflict markers");

const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="kr0 Game Studio: design briefs for our games and how our AI agent crew works.">
<style>:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${page.slice(0, split).trim()}
</head>
<body>
${page.slice(split).trim()}
</body>
</html>
`;

await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "pdf"), { recursive: true });
await writeFile(path.join(dist, "index.html"), doc);
await copyFile(path.join(src, "ways-of-working.md"), path.join(dist, "ways-of-working.md"));
await cp(path.join(root, "static"), dist, { recursive: true });
console.log("built dist/index.html");

// storage.googleapis.com serves exact object paths only: a link to "play/x/" 404s instead of
// opening play/x/index.html. Fail the build on any local link that doesn't name a real file.
const broken = [...doc.matchAll(/\b(?:href|src)="([^"#?]+)/g)]
  .map((m) => m[1])
  .filter((u) => !/^(?:[a-z]+:|\/\/)/i.test(u))
  .filter((u) => u.endsWith("/") || !existsSync(path.join(dist, u)));
if (broken.length) throw new Error("links to missing files (link the file, e.g. dir/index.html):\n  " + [...new Set(broken)].join("\n  "));

if (withPdf) await renderPdfs().catch((e) => {
  if (process.env.REQUIRE_PDF) throw e;
  console.warn(`PDF render skipped, shipping committed PDFs from static/pdf/: ${e.message.split("\n")[0]}`);
});

async function renderPdfs() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
  );
  const tab = await browser.newPage({ colorScheme: "light" });
  const errors = [];
  tab.on("pageerror", (e) => errors.push(e.message));
  for (const view of PDF_VIEWS) {
    await tab.goto(`${pathToFileURL(path.join(dist, "index.html")).href}#${view}`);
    await tab.waitForLoadState("networkidle").catch(() => {});
    // Lazy images below the fold never load before print; force them and wait.
    await tab.evaluate(async () => {
      const imgs = [...document.images];
      imgs.forEach((im) => { im.loading = "eager"; });
      await Promise.all(imgs.map((im) => im.complete ? im.decode().catch(() => {}) :
        new Promise((r) => { im.onload = () => im.decode().catch(() => {}).then(r); im.onerror = r; })));
    });
    await tab.emulateMedia({ media: "print", colorScheme: "light" });
    const out = path.join(dist, "pdf", `${view}-design-brief.pdf`);
    await tab.pdf({
      path: out, format: "Letter", printBackground: true,
      margin: { top: "0.6in", bottom: "0.6in", left: "0.6in", right: "0.6in" },
    });
    console.log(`built ${path.relative(root, out)}`);
  }
  await browser.close();
  if (errors.length) throw new Error("page errors:\n" + errors.join("\n"));
}
