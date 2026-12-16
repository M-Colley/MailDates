import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { ensureModel } from "./model.mjs";
import {
  openRunning,
  signIn,
  startBackground,
  stopBackground,
} from "./startup.mjs";

const root = dirname(import.meta.dirname);
const nodeHelp =
  "Install Node.js LTS for Windows x64 (24.12 or newer) from https://nodejs.org/en/download with npm, then reopen this launcher.";

function runNode(args, label) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, NODE_LLAMA_CPP_POSTINSTALL: "skip" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${label} stopped. See the message above.`);
}

function npm(...args) {
  const cli = join(
    dirname(process.execPath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
  if (!existsSync(cli)) throw new Error(nodeHelp);
  runNode([cli, ...args], "npm");
}

export function dependenciesReady(directory = root) {
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  const { packages } = read(join(directory, "package-lock.json"));
  // A lockfile update can change a transitive dependency on its own.
  return Object.entries(packages).every(([path, pkg]) => {
    if (!path || pkg.dev || pkg.optional || pkg.devOptional) return true;
    const file = join(directory, path, "package.json");
    return existsSync(file) && read(file).version === pkg.version;
  });
}

function ensureDependencies() {
  if (!dependenciesReady()) {
    console.log(
      "Installing MailDates dependencies in the application folder...",
    );
    npm("ci", "--omit=dev", "--omit=optional", "--no-audit", "--no-fund");
  }
}

async function confirm(question) {
  if (!process.stdin.isTTY)
    throw new Error("Run this command in an interactive window.");
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await prompt.question(question + " [y/N] ");
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}

async function prepare() {
  ensureDependencies();
  await ensureModel();
  npm("run", "build");
}

async function enable() {
  console.log(`MailDates will install its dependencies and local model in this folder.
It will trust a dedicated five-year localhost certificate for your Windows
account. Protect the private key stored in the data folder.

MailDates will start in the background now and at each Windows sign-in.
The MailDates shortcut in your Startup folder launches a local service
with access to your Outlook profile. The model loads only on demand.
Keep this folder in a trusted location. To stop the service and remove
the shortcut, use Disable automatic startup.cmd.

You can use Start MailDates.cmd for browser access without this setup.
The Outlook add-in requires one manual installation.\n`);
  if (
    !(await confirm("Set up the certificate and start MailDates at sign-in?"))
  ) {
    console.log("Cancelled. No settings changed.");
    return;
  }
  await stopBackground();
  await prepare();
  const { installCertificate } = await import("./certificate.mjs");
  await installCertificate();
  await startBackground();
  console.log(`
MailDates is running in the background. You can close this window.

1. Visit https://aka.ms/olksideload and sign in to the Outlook account you use.
2. Under My add-ins, find Custom Addins. Choose Add a custom add-in, then Add from File.
3. Select this file and confirm installation in Outlook.

   ${join(root, "manifest.xml")}

4. Open an email in Outlook. In Apps, choose MailDates and select Find dates.
   If your organisation restricts custom add-ins, use the browser instead.

Microsoft's instructions
https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/sideload-outlook-add-ins-for-testing`);
}

async function disable() {
  signIn("remove");
  console.log("Automatic startup is disabled.");
  await stopBackground();
  console.log("MailDates has stopped.");
  if (await confirm("Also remove this copy's trusted MailDates certificate?")) {
    const { removeCertificate } = await import("./certificate.mjs");
    console.log(
      (await removeCertificate())
        ? "Certificate removed."
        : "No MailDates certificate found.",
    );
  }
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (
    process.platform !== "win32" ||
    process.arch !== "x64" ||
    major < 24 ||
    (major === 24 && minor < 12)
  )
    throw new Error(nodeHelp);
  if (process.argv.length === 3 && process.argv[2] === "--enable")
    return enable();
  if (process.argv.length === 3 && process.argv[2] === "--disable")
    return disable();
  if (process.argv.length > 2) throw new Error("Unexpected launcher argument.");
  if (await openRunning()) return;
  await prepare();
  console.log(
    "Keep this window open while using MailDates. Press Ctrl+C to stop.",
  );
  runNode(["src/server.ts", "--open"], "MailDates");
}

if (import.meta.main) {
  try {
    await main();
  } catch (e) {
    console.error("\n" + e.message);
    process.exitCode = 1;
  }
}
