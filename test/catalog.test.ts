import assert from "node:assert/strict";
import { test } from "node:test";
import { modelById } from "../src/catalog.ts";

test("local models use immutable revisions and checksum verification", () => {
  for (const id of ["qwen", "nanbeige"]) {
    const model = modelById(id);
    assert.equal(model.id, id);
    assert.match(
      model.url,
      /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/.+Q4_K_M\.gguf/,
    );
    assert.match(model.sha256, /^[a-f0-9]{64}$/);
    assert.ok(model.size > 2e9 && model.size < 3e9);
  }
  assert.throws(() => modelById("../other.gguf"));
});
