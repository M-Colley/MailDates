import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";

const directory = join(import.meta.dirname, "..", "models");
const model = join(directory, "qwen3-4b.gguf");
const partial = model + ".part";
const url =
  "https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf?download=true";
const size = 2_497_281_120;
const sha256 =
  "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";

async function fileSize(path) {
  try {
    const info = await lstat(path);
    if (!info.isFile()) throw new Error(`Expected a regular file at ${path}`);
    return info.size;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

function invalid(path) {
  return new Error(
    `Model verification failed. Move this file aside and restart MailDates to download a clean copy.\n${path}`,
  );
}

async function verify(path) {
  console.log("Checking the Qwen3 4B model against its SHA-256 digest...");
  if ((await fileSize(path)) !== size) throw invalid(path);
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest("hex") !== sha256) throw invalid(path);
  console.log("Model verified.");
}

async function download(offset) {
  const headers = { "Accept-Encoding": "identity" };
  if (offset > 0) headers.Range = `bytes=${offset}-`;
  const response = await fetch(url, { headers });
  const resume = response.status === 206;
  const start = resume ? offset : 0;
  const range = response.headers.get("content-range");
  const length = response.headers.get("content-length");
  if (
    (!resume && response.status !== 200) ||
    (resume && range !== `bytes ${offset}-${size - 1}/${size}`) ||
    (length !== null && Number(length) !== size - start) ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error(
      `Unexpected model response from Hugging Face (HTTP ${response.status}).`,
    );
  }

  let received = start;
  let next = 0;
  await pipeline(
    response.body,
    async function* progress(chunks) {
      for await (const chunk of chunks) {
        received += chunk.byteLength;
        if (received > size)
          throw new Error("The download exceeded the expected size.");
        if (Date.now() >= next || received === size) {
          const percent = Math.floor((100 * received) / size);
          console.log(
            `Qwen3 4B   ${percent}%   ${Math.floor(received / 1e6)} of ${Math.ceil(size / 1e6)} MB`,
          );
          next = Date.now() + 5000;
        }
        yield chunk;
      }
    },
    createWriteStream(partial, { flags: start ? "a" : "w" }),
  );
  if (received !== size) throw new Error("The download stopped early.");
}

export async function ensureModel() {
  if ((await fileSize(model)) !== null) return verify(model);
  await mkdir(directory, { recursive: true });
  console.log(
    "Downloading Qwen3 4B Instruct 2507 (2.50 GB) from Hugging Face.",
  );
  for (let attempt = 1; ; attempt++) {
    const offset = (await fileSize(partial)) ?? 0;
    if (offset > size) throw invalid(partial);
    if (offset === size) break;
    try {
      await download(offset);
      break;
    } catch (e) {
      if (attempt === 3 || e.code === "ENOSPC") {
        throw new Error(
          `${e.message} Check your network and free disk space. Restart MailDates to resume.`,
        );
      }
      console.warn(`${e.message} Retrying...`);
      await wait(attempt * 2000);
    }
  }
  await verify(partial);
  if ((await fileSize(model)) !== null) return verify(model);
  await rename(partial, model);
}

if (import.meta.main) {
  try {
    await ensureModel();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
