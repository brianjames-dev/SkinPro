// Both Windows launchers run this with the selected Node runtime.
require("./check-node.cjs");
const { execSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const src = path.resolve(__dirname, "..");
const modules = path.join(src, "node_modules");
const stamp = ".skinpro-install";
const manifests = ["package.json", "package-lock.json"];

function hasNext(directory) {
  const files = ["next/dist/bin/next"];
  if (process.platform === "win32") {
    files.push(".bin/next.cmd", "@next/swc-win32-x64-msvc/next-swc.win32-x64-msvc.node");
  }
  return files.every(file => fs.existsSync(path.join(directory, file)));
}

function setup() {
  const hash = createHash("sha256").update([process.version, process.platform, process.arch].join("/"));
  for (const file of manifests) hash.update(fs.readFileSync(path.join(src, file)));
  const expected = hash.digest("hex");
  const marker = path.join(modules, stamp);
  if (fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === expected &&
      hasNext(modules)) return;

  // npm ci clears node_modules before downloading. Build beside the working
  // installation so a failed download or a locked file leaves it intact.
  console.log("Installing SkinPro packages. Please keep this window open.");
  const stage = fs.mkdtempSync(path.join(src, ".skinpro-setup-"));
  const staged = path.join(stage, "node_modules");
  const previous = path.join(stage, "previous");
  let keepPrevious = false;
  try {
    for (const file of manifests) fs.copyFileSync(path.join(src, file), path.join(stage, file));
    execSync("npm ci --include=dev --include=optional --no-audit --no-fund", { cwd: stage, stdio: "inherit" });
    if (!hasNext(staged)) throw new Error("Next.js or its platform files are missing.");
    fs.writeFileSync(path.join(staged, stamp), expected);
    if (fs.existsSync(modules)) fs.renameSync(modules, previous);
    try {
      fs.renameSync(staged, modules);
    } catch (error) {
      if (fs.existsSync(previous)) {
        keepPrevious = true;
        fs.renameSync(previous, modules);
        keepPrevious = false;
      }
      throw error;
    }
  } finally {
    if (keepPrevious) console.error("Previous packages saved in", previous);
    else fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  }
}

try {
  setup();
} catch (error) {
  console.error("Could not install SkinPro packages.", error.message);
  process.exitCode = 1;
}
