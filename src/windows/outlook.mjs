import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./outlook.ps1", import.meta.url));
const limit = 8 * 1024 * 1024;
let pending = Promise.resolve();

function invoke(input) {
  return new Promise((resolve, reject) => {
    const powershell = join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    const child = spawn(
      powershell,
      // Apply RemoteSigned to this child only. Group Policy still takes priority.
      [
        "-NoProfile",
        "-NoLogo",
        "-NonInteractive",
        "-STA",
        "-ExecutionPolicy",
        "RemoteSigned",
        "-File",
        script,
      ],
      {
        windowsHide: true,
        timeout: 90_000,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    const chunks = [];
    let size = 0;
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else child.kill();
    });
    child.on("error", () =>
      reject(new Error("Windows PowerShell is unavailable.")),
    );
    child.on("close", (code, signal) => {
      if (size > limit)
        return reject(new Error("The Outlook response is too large."));
      if (signal)
        return reject(
          new Error(
            "Outlook took too long. Check the calendar before retrying.",
          ),
        );
      let result;
      try {
        result = JSON.parse(
          Buffer.concat(chunks)
            .toString("utf8")
            .replace(/^\uFEFF/, ""),
        );
      } catch {
        return reject(
          new Error(
            "Windows could not run the Outlook bridge. Check your PowerShell script policy.",
          ),
        );
      }
      if (code !== 0 || result.error)
        return reject(
          new Error(result.error || "Outlook could not complete the request."),
        );
      resolve(result);
    });
    // A failed PowerShell startup can close stdin early. The exit handler reports that failure.
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });
}

// Serialize calls so concurrent saves cannot race the duplicate check.
export async function windowsCall(request) {
  if (process.platform !== "win32")
    throw new Error("This bridge needs classic Outlook on Windows.");
  const input = JSON.stringify(request);
  if (!input || Buffer.byteLength(input) > limit)
    throw new Error("Invalid Outlook request size.");
  const result = pending.then(() => invoke(input));
  pending = result.catch(() => {});
  return result;
}
