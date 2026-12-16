import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
await build({
  entryPoints: ["src/app.ts"],
  bundle: true,
  minify: true,
  target: "es2022",
  outfile: "public/app.js",
  legalComments: "eof",
});
for (const pane of [false, true]) {
  const title = pane ? "taskpane" : "index";
  await writeFile(
    "public/" + title + ".html",
    `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MailDates</title>
<link rel="icon" href="/icons/icon-32.png"><link rel="stylesheet" href="/style.css">
${pane ? '<script src="https://appsforoffice.microsoft.com/lib/1/hosted/office.js"></script>' : ""}
<script src="/app.js" defer></script></head><body>
<main id="app" data-pane="${pane}"><p>Opening MailDates…</p></main></body></html>`,
  );
}
