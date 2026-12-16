import { execFileSync } from "node:child_process";
import {
  KeyObject,
  X509Certificate,
  createPrivateKey,
  randomBytes,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const data = join(import.meta.dirname, "../data");
const commonName = "CN=localhost, O=MailDates";
const filename = "localhost.crt";
const privateKey = "localhost.key";

async function generate() {
  await import("reflect-metadata");
  const x = await import("@peculiar/x509");
  const algorithm = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
  const keys = await crypto.subtle.generateKey(algorithm, true, [
    "sign",
    "verify",
  ]);
  const expires = new Date();
  expires.setUTCFullYear(expires.getUTCFullYear() + 5);
  const cert = await x.X509CertificateGenerator.createSelfSigned({
    name: commonName,
    serialNumber: "01" + randomBytes(15).toString("hex"),
    notBefore: new Date(Date.now() - 300000),
    notAfter: expires,
    keys,
    signingAlgorithm: algorithm,
    extensions: [
      new x.BasicConstraintsExtension(false, undefined, true),
      new x.KeyUsagesExtension(x.KeyUsageFlags.digitalSignature, true),
      new x.ExtendedKeyUsageExtension([x.ExtendedKeyUsage.serverAuth]),
      new x.SubjectAlternativeNameExtension([
        { type: "dns", value: "localhost" },
      ]),
    ],
  });
  const key = KeyObject.from(keys.privateKey).export({
    type: "pkcs8",
    format: "pem",
  });
  return { cert: cert.toString("pem"), key };
}

// Only the public certificate crosses the process boundary.
function trust(operation, cert) {
  const change =
    operation === "add"
      ? "if (-not $found) { $store.Add($cert) }"
      : "if ($found) { $store.Remove($cert) }";
  const command = `
    $ErrorActionPreference = 'Stop'
    $bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
    $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($bytes)
    $store = [System.Security.Cryptography.X509Certificates.X509Store]::new('Root','CurrentUser')
    try {
      $store.Open('ReadWrite')
      $found = $store.Certificates.Contains($cert)
      ${change}
      if ($store.Certificates.Contains($cert) -ne $${operation === "add"}) {
        throw 'The MailDates certificate change was declined or blocked.'
      }
    } finally {
      $store.Close()
      $cert.Dispose()
    }
  `;
  const shell = join(
    process.env.SystemRoot,
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  execFileSync(
    shell,
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
    {
      input: cert.raw.toString("base64"),
      windowsHide: true,
      stdio: ["pipe", "ignore", "inherit"],
    },
  );
}

function readLeaf(path) {
  const cert = new X509Certificate(readFileSync(path));
  if (
    cert.ca ||
    cert.subject !== "CN=localhost\nO=MailDates" ||
    cert.subjectAltName !== "DNS:localhost" ||
    cert.keyUsage?.join() !== "1.3.6.1.5.5.7.3.1" ||
    cert.issuer !== cert.subject ||
    !cert.verify(cert.publicKey)
  ) {
    throw new Error(
      "Unexpected localhost certificate. Check the MailDates data folder.",
    );
  }
  return cert;
}

export async function installCertificate(dir = data, update = trust) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, filename);
  const key = join(dir, privateKey);
  if (existsSync(path)) {
    const cert = readLeaf(path);
    if (
      !existsSync(key) ||
      cert.validToDate.getTime() - Date.now() < 86400000 * 30
    ) {
      await removeCertificate(dir, update);
    }
  }
  if (!existsSync(path)) {
    const pair = await generate();
    writeFileSync(key, pair.key, { mode: 0o600, flag: "wx" });
    try {
      writeFileSync(path, pair.cert, { flag: "wx" });
    } catch (error) {
      unlinkSync(key);
      throw error;
    }
  }
  const cert = readLeaf(path);
  if (!cert.checkPrivateKey(createPrivateKey(readFileSync(key)))) {
    throw new Error("The local MailDates certificate and key do not match.");
  }
  update("add", cert);
  return true;
}

export async function removeCertificate(dir = data, update = trust) {
  const path = join(dir, filename);
  if (!existsSync(path)) return false;
  update("remove", readLeaf(path));
  unlinkSync(path);
  const key = join(dir, privateKey);
  if (existsSync(key)) unlinkSync(key);
  return true;
}
