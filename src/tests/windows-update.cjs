// Run with node src/tests/windows-update.cjs on Windows. Only disposable clones
// and a private LOCALAPPDATA are used. No studio database or tunnel is started.
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const legacy = '@echo off\nsetlocal\ncd /d "%~dp0"\ngit fetch\ngit pull\n';
const updater = fs.readFileSync(path.join(root, "Update_SkinPro.bat"), "utf8").replaceAll("\r\n", "\n");
for (const eol of ["\n", "\r\n"]) {
  const oldLength = Buffer.byteLength(legacy.replaceAll("\n", eol));
  const resumed = updater.replaceAll("\n", eol).slice(oldLength);
  assert.ok(resumed.startsWith('if not "%errorlevel%"=="0" goto pull_failed'));
}
if (process.platform !== "win32") {
  console.log("Legacy LF and CRLF handoff positions passed. Windows is required for the batch tests.");
  process.exit(0);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "sp-"));
const upstream = path.join(temp, "upstream");
const client = path.join(temp, "SkinPro Demo");
const src = path.join(client, "src");
const marker = path.join(src, "node_modules", ".skinpro-install");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
function commit(message) {
  git(upstream, "add", ".");
  git(upstream, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", message);
}

// Simulate a machine with no usable Node on PATH. Git, Windows and its
// built-in tools remain available. Do not change the runner's installation.
const system = path.join(process.env.SystemRoot, "System32");
const gitDir = path.dirname(execFileSync("where.exe", ["git.exe"], { encoding: "utf8" }).split(/\r?\n/)[0]);
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (["PATH", "LOCALAPPDATA"].includes(key.toUpperCase())) delete env[key];
}
env.PATH = [gitDir, system, process.env.SystemRoot, path.join(system, "WindowsPowerShell", "v1.0")].join(";");
env.LOCALAPPDATA = path.join(temp, "Local Data");
env.SKINPRO_DATA_DIR = path.join(temp, "data");
function run(command, cwd = client, expectSuccess = true) {
  const result = spawnSync(process.env.ComSpec, ["/d", "/c", command], {
    cwd, env, input: "\r\n", encoding: "utf8", timeout: 480_000
  });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  assert.equal(result.status === 0, expectSuccess, output);
  return output;
}

try {
  fs.mkdirSync(upstream);
  git(upstream, "init", "-b", "main");
  fs.writeFileSync(path.join(upstream, "Update_SkinPro.bat"), legacy);
  commit("Original updater");
  git(temp, "-c", "core.autocrlf=true", "clone", upstream, client);
  const tracked = git(root, "ls-files", "-z", "src", "Update_SkinPro.bat", "Run_SkinPro.bat");
  for (const file of tracked.split("\0").filter(Boolean)) {
    fs.mkdirSync(path.dirname(path.join(upstream, file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(upstream, file));
  }
  commit("One-click update");

  const update = "Update_SkinPro.bat";
  const first = run(update);
  assert.equal(git(client, "rev-parse", "HEAD"), git(upstream, "rev-parse", "HEAD"));
  console.log("Legacy updater pulled the new version. Setup ran on first pull:", fs.existsSync(marker));
  console.log(first);
  // Run_SkinPro calls this exact helper before it starts the server.
  const launch = run("call scripts\\windows-setup.cmd && node.exe -p process.version", src);
  assert.match(launch, /v24\.\d+\.\d+/);
  assert.ok(fs.existsSync(marker));
  console.log("Portable Node and npm ci succeeded.");
  const second = run(update);
  assert.match(second, /SkinPro is up to date/);
  assert.doesNotMatch(second, /Setting up Node.js|Installing SkinPro packages/);
  console.log("Repeated update reused the installation.");
  console.log(run("call scripts\\windows-setup.cmd && npm.cmd run test:sqlite", src));

  const original = fs.readFileSync(marker, "utf8");
  const lock = path.join(src, "package-lock.json");
  fs.writeFileSync(lock, "broken lockfile");
  assert.match(run(update, client, false), /Setup did not finish/);
  assert.equal(fs.readFileSync(marker, "utf8"), original);
  assert.ok(fs.existsSync(path.join(src, "node_modules", ".bin", "next.cmd")));
  git(client, "remote", "set-url", "origin", path.join(temp, "missing"));
  assert.match(run(update, client, false), /Setup was skipped/);
  assert.equal(fs.readFileSync(marker, "utf8"), original);
  console.log("Failed installation and Git pull both preserved the working packages.");
} finally {
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
