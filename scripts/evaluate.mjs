// Run the synthetic dataset with the selected model. No Outlook calls.
import { readFileSync } from "node:fs";
import { activeModel, extract } from "../src/model.ts";
const messages = JSON.parse(
  readFileSync(new URL("../guide/models/emails.json", import.meta.url), "utf8"),
);
const rows = [];
for (const [subject, body] of messages) {
  const start = performance.now();
  const { events } = await extract({ subject, body, received: "2026-12-16" });
  rows.push({
    seconds: (performance.now() - start) / 1000,
    peakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
    titles: events.map((item) => item.title),
  });
}
const times = rows.map((row) => row.seconds).sort((a, b) => a - b);
const mid = Math.floor(times.length / 2);
const median =
  times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2;
console.log(
  JSON.stringify(
    { model: activeModel.id, medianSeconds: median, results: rows },
    null,
    2,
  ),
);
