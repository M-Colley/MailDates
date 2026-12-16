import { execFile, execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const origin = "http://127.0.0.1:3442";
const stateFile = join(import.meta.dirname, "../data/background.json");

// The helper resolves the current user's Startup folder. Tests pass a scratch path.
export function signIn(action, folder) {
  const script = join(import.meta.dirname, "signin.js");
  const args = ["//Nologo", script, process.execPath];
  if (action !== "start") args.push(action);
  if (folder) args.push(folder);
  try {
    execFileSync(
      join(process.env.SystemRoot, "System32", "cscript.exe"),
      args,
      { windowsHide: true, timeout: 10_000, stdio: "pipe" },
    );
  } catch (error) {
    throw new Error(
      error.stdout?.toString().trim() ||
        "Windows Script Host could not configure MailDates. Check your organisation's sign-in policy.",
    );
  }
}

export async function status() {
  try {
    const response = await fetch(origin + "/health", {
      headers: { connection: "close" },
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    });
    if (response.ok) {
      const info = await response.json();
      if (
        info.app === "MailDates" &&
        Number.isSafeInteger(info.pid) &&
        typeof info.https === "boolean" &&
        typeof info.background === "boolean"
      )
        return info;
    }
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return null;
  }
  throw new Error(
    "Check for an older MailDates window or another application using port 3442.",
  );
}

async function tokenFor(info, state = stateFile) {
  try {
    const record = JSON.parse(await readFile(state, "utf8"));
    if (
      info.pid === record.pid &&
      typeof record.token === "string" &&
      record.token
    )
      return record.token;
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
  throw new Error(
    "The running server does not match this folder. Check which copy is running.",
  );
}

export async function openRunning() {
  const running = await status();
  if (!running) return false;
  if (running.background) await tokenFor(running);
  execFile(
    join(process.env.SystemRoot, "System32", "rundll32.exe"),
    ["url.dll,FileProtocolHandler", origin + "/"],
    { windowsHide: true },
    (error) => {
      if (error) console.log("Open " + origin + " in your browser.");
    },
  );
  return true;
}

export async function stopBackground(state = stateFile) {
  const current = await status();
  if (!current) return;
  if (!current.background)
    throw new Error(
      "Press Ctrl+C in the open MailDates window. Then run this command again.",
    );

  const token = await tokenFor(current, state);
  const response = await fetch(origin + "/shutdown", {
    method: "POST",
    headers: { "x-maildates-token": token, connection: "close" },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok || !(await response.json()).stopping)
    throw new Error(
      "MailDates could not stop. Finish any active requests and retry.",
    );
  for (let attempt = 0; attempt < 50; attempt++) {
    await wait(200);
    if (!(await status())) return;
  }
  throw new Error("MailDates is still stopping. Please try again shortly.");
}

export async function startBackground() {
  signIn("start");
  for (let attempt = 0; attempt < 180; attempt++) {
    await wait(250);
    const current = await status();
    if (!current?.background) continue;
    await tokenFor(current);
    if (current.https) {
      try {
        signIn("install");
      } catch (error) {
        await stopBackground();
        throw error;
      }
      return;
    }
  }
  await stopBackground();
  throw new Error(
    "MailDates did not start with HTTPS. Check ports 3442 and 3443 and run Start MailDates.cmd for diagnostics.",
  );
}
