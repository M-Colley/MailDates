import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempDisposableSync, readFileSync } from "node:fs";
import { get } from "node:https";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  installCertificate,
  removeCertificate,
} from "../scripts/certificate.mjs";
import { startServer } from "../src/server.ts";

function scratch(t) {
  const dir = mkdtempDisposableSync(join(tmpdir(), "maildates-tls-"));
  t.after(() => dir.remove());
  return dir.path;
}

async function port() {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const number = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return number;
}
test("setup reuses its localhost leaf and removes only its own certificate", async (t) => {
  const dir = scratch(t);
  const calls = [];
  const update = (op, c) => {
    calls.push([op, c.fingerprint256]);
    assert(!c.ca);
    assert.equal(c.subjectAltName, "DNS:localhost");
    assert.equal(c.checkHost("another.example.org"), undefined);
    assert.deepEqual(c.keyUsage, ["1.3.6.1.5.5.7.3.1"]);
  };
  await installCertificate(dir, update);
  await installCertificate(dir, update);
  await removeCertificate(dir, update);
  assert.equal(await removeCertificate(dir, update), false);
  assert.deepEqual(
    calls.map((c) => c[0]),
    ["add", "add", "remove"],
  );
  assert.equal(new Set(calls.map((c) => c[1])).size, 1);
  assert(!existsSync(join(dir, "localhost.key")));
});
test("background helper serves local TLS and authenticates shutdown without touching the Windows trust store", async (t) => {
  const dir = scratch(t);
  const state = join(dir, "background.json");
  const base = {
    background: true,
    dir,
    port: await port(),
    tlsPort: await port(),
  };
  await assert.rejects(startServer(base), /complete setup/);
  assert(!existsSync(state));
  await installCertificate(dir, () => {});
  const { web, secure, stop } = await startServer(base);
  t.after(() => {
    if (web.listening) stop();
  });
  const root = "http://127.0.0.1:" + base.port;
  const status = await (await fetch(root + "/health")).json();
  assert.deepEqual(status, {
    pid: process.pid,
    background: true,
    app: "MailDates",
    https: true,
  });
  assert.equal(web.address().address, "127.0.0.1");
  assert.equal(secure.address().address, "127.0.0.1");
  const match = JSON.parse(readFileSync(state, "utf8"));
  assert.equal(match.pid, status.pid);
  assert.match(match.token, /^[a-f0-9]{64}$/);
  const httpsStatus = await new Promise((resolve, reject) => {
    get(
      {
        hostname: "localhost",
        family: 4,
        port: base.tlsPort,
        path: "/icons/icon-32.png",
        ca: readFileSync(join(dir, "localhost.crt")),
        agent: false,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    ).on("error", reject);
  });
  assert.equal(httpsStatus, 200);
  const shutdown = (headers) =>
    fetch(root + "/shutdown", { method: "POST", headers });
  const auth = { "x-maildates-token": match.token };
  assert.equal((await shutdown({})).status, 403);
  assert.equal((await shutdown({ ...auth, origin: root })).status, 403);
  assert.equal((await shutdown(auth)).status, 200);
  assert.equal(web.listening, false);
  assert.equal(secure.listening, false);
  assert(!existsSync(state));
});
