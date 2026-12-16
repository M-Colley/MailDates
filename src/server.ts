import http from "node:http";
import https from "node:https";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFile } from "node:child_process";
import { service } from "./api.ts";
const root = join(import.meta.dirname, "../public");
const resources: Record<string, string> = {
  "/": "index.html",
  "/taskpane.html": "taskpane.html",
  "/app.js": "app.js",
  "/style.css": "style.css",
};
const types: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  png: "image/png",
};
const cdn =
  "https://appsforoffice.microsoft.com https://officeapis.public.onecdn.static.microsoft https://res.cdn.office.net";
export function handler(origin: string, run = service()): http.RequestListener {
  return async (req, res) => {
    const uri = req.url ?? "";
    const pane = uri.split("?")[0] === "/taskpane.html";
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const ancestors = pane
      ? "https://outlook.office.com https://outlook.office365.com https://outlook.live.com https://*.cloud.microsoft https://*.office.com"
      : "'none'";
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors " +
        ancestors +
        "; script-src 'self' " +
        (pane ? cdn : "") +
        "; connect-src 'self'; form-action 'none'; img-src 'self' data:",
    );
    const fail = (code: number, msg: string) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: msg }));
    };
    if (req.headers.host !== new URL(origin).host)
      return fail(403, "Unavailable host.");
    if (req.method === "POST" && uri === "/api") {
      if (
        req.headers.origin !== origin ||
        req.headers["x-maildates"] !== "1" ||
        req.headers["content-type"] !== "application/json"
      )
        return fail(403, "Open the local MailDates page.");
      const cancel = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) cancel.abort();
      });
      try {
        const parts: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 2_000_000)
            return fail(413, "Shorten the message and try again.");
          parts.push(chunk);
        }
        const result = await run(
          JSON.parse(Buffer.concat(parts).toString("utf8")),
          cancel.signal,
        );
        res.writeHead(200, {
          "Content-Type": "application/json; charset=utf-8",
        });
        res.end(JSON.stringify(result));
      } catch (error) {
        if (!res.destroyed)
          fail(
            400,
            error instanceof Error &&
              error.name !== "SyntaxError" &&
              error.name !== "ZodError"
              ? error.message
              : "Check the request data or saved group index.",
          );
      }
      return;
    }
    const path = uri.split("?")[0];
    const file = /^\/icons\/icon-(16|32|64|80|128)\.png$/.test(path)
      ? path.slice(1)
      : Object.hasOwn(resources, path)
        ? resources[path]
        : null;
    if (req.method !== "GET" || !file) return fail(404, "Page unavailable.");
    try {
      const content = readFileSync(join(root, file));
      res.writeHead(200, { "Content-Type": types[file.split(".").pop()!] });
      res.end(content);
    } catch {
      fail(503, "Run npm run build to prepare MailDates.");
    }
  };
}
if (import.meta.main) {
  const app = service();
  const local = "http://127.0.0.1:3442";
  const web = http.createServer(handler(local, app));
  web.on("error", () => {
    console.error(
      "Cannot start MailDates on port 3442. Check for another running copy.",
    );
    process.exitCode = 1;
  });
  web.listen(3442, "127.0.0.1", () => {
    console.log("MailDates is running at " + local + ". Press Ctrl+C to stop.");
    if (process.argv.includes("--open"))
      execFile(
        "rundll32.exe",
        ["url.dll,FileProtocolHandler", local + "/"],
        { windowsHide: true },
        (error) => {
          if (error) console.log("Open " + local + " in your browser.");
        },
      );
    const dir = join(homedir(), ".office-addin-dev-certs");
    const cert = join(dir, "localhost.crt"),
      key = join(dir, "localhost.key");
    if (existsSync(cert) && existsSync(key)) {
      try {
        const secure = https.createServer(
          { cert: readFileSync(cert), key: readFileSync(key) },
          handler("https://localhost:3443", app),
        );
        secure.on("error", () =>
          console.error("Cannot open add-in port 3443. Browser mode is ready."),
        );
        secure.listen(3443, "127.0.0.1", () =>
          console.log(
            "Outlook task pane at https://localhost:3443/taskpane.html",
          ),
        );
      } catch {
        console.error(
          "Cannot read the local Office certificate. Browser mode is ready.",
        );
      }
    } else
      console.log(
        "Browser mode. To enable the optional Outlook button, see README.md.",
      );
  });
}
