import http from "node:http";
import https from "node:https";
import {
  readFileSync,
  existsSync,
  writeFileSync,
  unlinkSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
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

// Start a single shared service for both interfaces. Administrative requests
// are restricted to the loopback HTTP listener and the per-launch secret.
export async function startServer({
  background = false,
  dir = join(import.meta.dirname, "../data"),
  port = 3442,
  tlsPort = 3443,
} = {}) {
  const app = service();
  const state = join(dir, "background.json");
  const token = randomBytes(32).toString("hex");
  let secure: https.Server | undefined;
  const local = "http://127.0.0.1:" + port;
  const routes = handler(local, app);
  let registered = false;
  function cleanup() {
    if (!registered) return;
    registered = false;
    try {
      if (JSON.parse(readFileSync(state, "utf8")).token === token)
        unlinkSync(state);
    } catch {
      /* State may have been removed by the user. */
    }
  }
  function stop() {
    cleanup();
    secure?.close();
    web.close();
  }
  const web = http.createServer((req, res) => {
    if (req.headers.host === new URL(local).host) {
      if (req.url === "/health" && req.method === "GET") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(
          JSON.stringify({
            app: "MailDates",
            pid: process.pid,
            https: !!secure?.listening,
            background,
          }),
        );
        return;
      }
      if (req.url === "/shutdown" && req.method === "POST" && background) {
        const ok =
          registered &&
          !req.headers.origin &&
          req.headers["x-maildates-token"] === token;
        if (!ok) {
          res.writeHead(403).end();
          return;
        }
        res
          .writeHead(200, { "Content-Type": "application/json" })
          .end('{"stopping":true}');
        stop();
        return;
      }
    }
    routes(req, res);
  });
  try {
    const cert = join(dir, "localhost.crt"),
      key = join(dir, "localhost.key");
    if (existsSync(cert) && existsSync(key)) {
      try {
        secure = https.createServer(
          { cert: readFileSync(cert), key: readFileSync(key) },
          handler("https://localhost:" + tlsPort, app),
        );
        secure.listen(tlsPort, "127.0.0.1");
        await once(secure, "listening");
      } catch (err) {
        if (background) throw err;
        console.error(
          "Cannot start the HTTPS pane. Check port 3443 and the local certificate.",
        );
      }
    } else if (background) {
      throw new Error("Run Enable Outlook add-in.cmd to complete setup.");
    }
    web.listen(port, "127.0.0.1");
    await once(web, "listening");
    if (background) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(state, JSON.stringify({ pid: process.pid, token }), {
        mode: 0o600,
      });
      registered = true;
      process.once("exit", cleanup);
      web.once("close", () => {
        process.off("exit", cleanup);
        cleanup();
      });
    }
    return { web, secure, stop };
  } catch (err) {
    stop();
    throw err;
  }
}

if (import.meta.main) {
  try {
    const { secure } = await startServer({
      background: process.argv.includes("--background"),
    });
    const local = "http://127.0.0.1:3442/";
    console.log("MailDates is running at " + local + " Press Ctrl+C to stop.");
    if (secure?.listening)
      console.log("Outlook task pane at https://localhost:3443/taskpane.html");
    if (process.argv.includes("--open"))
      execFile(
        "rundll32.exe",
        ["url.dll,FileProtocolHandler", local],
        { windowsHide: true },
        (error) => {
          if (error) console.log("Open " + local + " in your browser.");
        },
      );
  } catch (err) {
    console.error(
      "Cannot start MailDates. Check for a running copy and review the setup guide.",
      err instanceof Error ? err.message : "",
    );
    process.exitCode = 1;
  }
}
