const [major, minor] = process.versions.node.split(".").map(Number);
const supported = major >= 24 || (major === 22 && minor >= 16);

if (!supported || !require("node:module").isBuiltin("node:sqlite")) {
  console.error(`SkinPro needs a supported Node.js release with built-in SQLite. Found ${process.version}.`);
  console.error("Install Node.js 24 LTS, then run npm ci in the src folder and restart SkinPro.");
  process.exit(1);
}
