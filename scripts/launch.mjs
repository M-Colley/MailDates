import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { ensureModel } from "./model.mjs";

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

function ensureDependencies() {
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  const { dependencies } = read(join(root, "package.json"));
  const ready = Object.entries(dependencies).every(([name, version]) => {
    const file = join(root, "node_modules", name, "package.json");
    return existsSync(file) && read(file).version === version;
  });
  if (!ready) {
    console.log(
      "Installing MailDates dependencies in the application folder...",
    );
    npm("ci", "--omit=dev", "--omit=optional", "--no-audit", "--no-fund");
  }
}

async function enable() {
  console.log(`The Outlook pane needs a trusted HTTPS connection to this computer.
Microsoft's office-addin-dev-certs tool will reuse a valid development
certificate or install "Developer CA for Microsoft Office Add-ins" in
Trusted Root Certification Authorities for your Windows user account.

This trust applies to applications using your Windows certificate store.
The tool may replace an invalid Office development certificate shared
by other local add-ins. It stores the localhost certificate and private
key in %USERPROFILE%\\.office-addin-dev-certs. Keep the key private.
New certificates last 30 days. Run this setup again to renew them.

You can use Start MailDates in a browser without installing a certificate.
The Outlook add-in still requires a separate manual installation.\n`);
  if (!process.stdin.isTTY)
    throw new Error("Run Enable Outlook add-in.cmd in an interactive window.");
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let answer;
  try {
    answer = await prompt.question(
      "Allow certificate setup for this Windows user? [y/N] ",
    );
  } finally {
    prompt.close();
  }
  if (!/^y(es)?$/i.test(answer.trim())) {
    console.log("Cancelled. Certificate settings are unchanged.");
    return;
  }
  ensureDependencies();
  const certs = await import("office-addin-dev-certs");
  await certs.ensureCertificatesAreInstalled();
  if (!certs.verifyCertificates()) {
    throw new Error(
      "Windows could not verify the Office development certificate.",
    );
  }
  console.log(`
1. Close any running MailDates server. Open Start MailDates.cmd and keep it running.
2. Visit https://aka.ms/olksideload and sign in to the Outlook account you use.
3. Under My add-ins, find Custom Addins. Choose Add a custom add-in, then Add from File.
4. Select this file and confirm installation in Outlook.

   ${join(root, "manifest.xml")}

5. Open an email in Outlook. In Apps, choose MailDates and select Find dates.
   If your organisation restricts custom add-ins, use the browser instead.

Microsoft's instructions
https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/sideload-outlook-add-ins-for-testing`);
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
  if (process.argv[2] === "--enable") return enable();
  if (process.argv.length > 2) throw new Error("Unexpected launcher argument.");
  ensureDependencies();
  await ensureModel();
  npm("run", "build");
  console.log(
    "Keep this window open while using MailDates. Press Ctrl+C to stop.",
  );
  runNode(["src/server.ts", "--open"], "MailDates");
}

try {
  await main();
} catch (e) {
  console.error("\n" + e.message);
  process.exitCode = 1;
}
