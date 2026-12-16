import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { dependenciesReady } from "../scripts/launch.mjs";
import {
  openRunning,
  signIn,
  status,
  stopBackground,
} from "../scripts/startup.mjs";

function scratch(t) {
  const path = mkdtempSync(join(tmpdir(), "MailDates startup "));
  t.after(() => rmSync(path, { force: true, recursive: true }));
  return path;
}

test("setup detects a lockfile-only update to a runtime dependency", (t) => {
  const root = scratch(t);
  const entry = "node_modules/tar";
  const packages = {
    "": { name: "example" },
    "node_modules/formatter": { dev: true },
    "node_modules/accelerator": { optional: true },
    [entry]: { version: "8.1.9" },
  };
  writeFileSync(join(root, "package-lock.json"), JSON.stringify({ packages }));
  mkdirSync(join(root, entry), { recursive: true });
  const installed = join(root, entry, "package.json");
  assert.equal(dependenciesReady(root), false);
  writeFileSync(installed, JSON.stringify({ version: "7.5.24" }));
  assert.equal(dependenciesReady(root), false);
  writeFileSync(installed, JSON.stringify({ version: "8.1.9" }));
  assert.equal(dependenciesReady(root), true);
});

test(
  "The Windows shortcut starts the local app and respects another installation",
  {
    skip: process.platform !== "win32",
  },
  async (t) => {
    // Run the real sign-in helper with an isolated folder and a harmless stub.
    const root = scratch(t);
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "src"));
    for (const name of ["signin.js", "startup.mjs"]) {
      copyFileSync(
        join(import.meta.dirname, "../scripts", name),
        join(root, "scripts", name),
      );
    }
    writeFileSync(
      join(root, "src/server.ts"),
      'require("node:fs").writeFileSync("started.txt", process.argv.slice(2).join(" "));',
    );
    const copy = await import(pathToFileURL(join(root, "scripts/startup.mjs")));
    const link = join(root, "MailDates.lnk");
    const marker = join(root, "started.txt");
    copy.signIn("install", root);
    copy.signIn("install", root);
    assert.ok(existsSync(link));
    assert.throws(() => signIn("remove", root), /Another MailDates/);
    assert.throws(() => signIn("install", root), /Another MailDates/);

    execFileSync(
      join(
        process.env.SystemRoot,
        "System32/WindowsPowerShell/v1.0/powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Start-Process -FilePath '.\\MailDates.lnk' -WindowStyle Hidden -Wait -ErrorAction Stop",
      ],
      { cwd: root, windowsHide: true, timeout: 15_000 },
    );
    for (let attempt = 0; attempt < 100 && !existsSync(marker); attempt++)
      await wait(100);
    assert.equal(readFileSync(marker, "utf8"), "--background");
    copy.signIn("remove", root);
    copy.signIn("remove", root);
    assert.ok(!existsSync(link));
  },
);

const info = { app: "MailDates", pid: 1000, background: true, https: true };
function offline() {
  throw new TypeError("Connection refused", {
    cause: { code: "ECONNREFUSED" },
  });
}

test("The launcher distinguishes a free port from an unrelated service", async (t) => {
  const request = t.mock.method(globalThis, "fetch", offline);
  assert.equal(await openRunning(), false);
  request.mock.mockImplementation(() => Response.json({ app: "Other" }));
  await assert.rejects(status(), /port 3442/);
});

test("Stopping validates server identity before sending the local token", async (t) => {
  const path = join(scratch(t), "background.json");
  const request = t.mock.method(globalThis, "fetch", () => Response.json(info));
  await assert.rejects(stopBackground(path), /does not match/);
  writeFileSync(path, JSON.stringify({ pid: 2000, token: "wrong" }));
  await assert.rejects(stopBackground(path), /does not match/);
  request.mock.mockImplementation(() =>
    Response.json({ ...info, background: false }),
  );
  await assert.rejects(stopBackground(path), /Ctrl\+C/);
  assert.equal(request.mock.callCount(), 3);

  writeFileSync(path, JSON.stringify({ pid: info.pid, token: "expected" }));
  let stopped = false;
  request.mock.mockImplementation((url, options) => {
    if (stopped) return offline();
    if (url === "http://127.0.0.1:3442/health") return Response.json(info);
    assert.equal(url, "http://127.0.0.1:3442/shutdown");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-maildates-token"], "expected");
    assert.equal(options.headers.connection, "close");
    assert.equal(options.redirect, "error");
    stopped = true;
    return Response.json({ stopping: true });
  });
  await stopBackground(path);
  assert.equal(stopped, true);
});
