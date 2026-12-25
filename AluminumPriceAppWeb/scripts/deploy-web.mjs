// Publishes dist to the website, keeping the code files of the recent releases beside the new ones.
// A page left open during an update still asks for its own files (the PDF builder, a job page…); hosting serves only
// the last upload, so without this they are gone and printing fails with "Failed to fetch dynamically imported module".
// Usage (after a build): node scripts/deploy-web.mjs [--prepare]   (--prepare: only fills dist, publishes nothing)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://alum-simaan-app.web.app/";
const HISTORY = "assets-history.json";
const KEEP_DAYS = 30;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
if (!existsSync(path.join(dist, "index.html"))) throw new Error("dist is empty: build first");

/** Releases on the site: [{ at, files }]. The first time there is no list yet: the last upload's own record is used. */
async function liveReleases() {
  const res = await fetch(SITE + HISTORY, { cache: "no-store" });
  if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) return res.json();
  const cacheDir = path.join(root, ".firebase");
  const cache = existsSync(cacheDir) ? readdirSync(cacheDir).find((f) => f.startsWith("hosting.")) : undefined;
  if (!cache) return [];
  const files = readFileSync(path.join(cacheDir, cache), "utf8").split("\n").map((l) => l.split(",")[0].replace(/\\/g, "/")).filter((f) => f.startsWith("assets/"));
  return [{ at: Date.now(), files }];
}

const own = readdirSync(path.join(dist, "assets")).map((f) => `assets/${f}`);
const recent = (await liveReleases()).filter((r) => Date.now() - r.at < KEEP_DAYS * 86400000);
const kept = [...new Set(recent.flatMap((r) => r.files))].filter((f) => /^assets\/[\w.-]+$/.test(f) && !existsSync(path.join(dist, f)));
mkdirSync(path.join(dist, "assets"), { recursive: true });
let saved = 0;
for (let i = 0; i < kept.length; i += 8) {
  await Promise.all(
    kept.slice(i, i + 8).map(async (f) => {
      const res = await fetch(SITE + f);
      // A file that is already gone comes back as the home page.
      if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) return;
      writeFileSync(path.join(dist, f), Buffer.from(await res.arrayBuffer()));
      saved++;
    })
  );
}
// Preparing twice must not record the kept files as this release's own.
const current = existsSync(path.join(dist, HISTORY)) ? null : { at: Date.now(), files: own };
if (current) writeFileSync(path.join(dist, HISTORY), JSON.stringify([current, ...recent]));
console.log(`kept ${saved} of ${kept.length} files from ${recent.length} earlier release(s)`);

if (!process.argv.includes("--prepare")) {
  const r = spawnSync("npx --yes firebase-tools@latest deploy --only hosting", { cwd: root, stdio: "inherit", shell: true });
  process.exit(r.status ?? 1);
}
