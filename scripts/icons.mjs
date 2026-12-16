import { fileURLToPath } from "node:url";
import sharp from "sharp";

const file = (name) =>
  fileURLToPath(new URL(`../public/icons/${name}`, import.meta.url));

for (const size of [16, 32, 64, 80, 128]) {
  await sharp(file("maildates.svg"))
    .resize(size, size)
    .png()
    .toFile(file(`icon-${size}.png`));
}
