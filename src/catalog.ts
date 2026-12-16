import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const directory = join(import.meta.dirname, "../models");
export const selection = join(directory, "selected.txt");

const catalog = {
  qwen: {
    name: "Qwen3 4B",
    file: "qwen3-4b.gguf",
    url: "https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf?download=true",
    size: 2497281120,
    sha256: "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597",
  },
  nanbeige: {
    name: "Nanbeige4.3-3B",
    file: "nanbeige4.3-3b.gguf",
    url: "https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF/resolve/fe50591c889c2beeb957f0bc39a9bec23783846f/Nanbeige4.3-3B-Q4_K_M.gguf?download=true",
    size: 2793675360,
    sha256: "13e6af49c47760a4f05cb438ca6d0828ff351f937e9f3fd78ae87a54b23c67d8",
  },
} as const;
export function modelById(id: string) {
  if (id !== "qwen" && id !== "nanbeige")
    throw Error("Choose qwen or nanbeige.");
  return { id, ...catalog[id], path: join(directory, catalog[id].file) };
}
export function selectedModel() {
  return modelById(
    existsSync(selection) ? readFileSync(selection, "utf8").trim() : "qwen",
  );
}
