import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, rename, writeFile } from "node:fs/promises";
import {
  directory,
  selection,
  selectedModel,
  modelById,
} from "../src/catalog.ts";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";

const requested = import.meta.main ? process.argv[2] : undefined;
const {
  path: model,
  name,
  url,
  size,
  sha256,
} = requested ? modelById(requested) : selectedModel();
const partial = model + ".part";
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
  console.log(`Checking the ${name} model against its SHA-256 digest...`);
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
            `${name}   ${percent}%   ${Math.floor(received / 1e6)} of ${Math.ceil(size / 1e6)} MB`,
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
    `Downloading ${name} (${(size / 1e9).toFixed(2)} GB) from Hugging Face.`,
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
    if (requested) {
      await writeFile(selection, requested + "\n");
      console.log(name + " selected. Restart MailDates to use this model.");
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
