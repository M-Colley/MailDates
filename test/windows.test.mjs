import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { windowsCall } from "../src/windows/outlook.mjs";

const windows = process.platform === "win32";
const smoke = windows && process.env.MAILDATES_TEST_OUTLOOK === "1";

async function runBridgeTests(...args) {
  await promisify(execFile)(
    join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    [
      "-NoProfile",
      "-NoLogo",
      "-NonInteractive",
      "-STA",
      "-ExecutionPolicy",
      "RemoteSigned",
      "-File",
      join(import.meta.dirname, "windows-bridge.ps1"),
      ...args,
    ],
    { windowsHide: true, timeout: 60_000 },
  );
}

test(
  "Windows bridge isolates messages, deduplicates retries and reads edits",
  { skip: !windows },
  async () => {
    await runBridgeTests();
  },
);

test(
  "Windows bridge validates inputs before touching Outlook",
  { skip: !windows },
  async () => {
    await assert.rejects(
      windowsCall({ action: "read", source: "not a message hash" }),
      /Invalid message identifier/,
    );
    const valid = {
      title: "Journée portes ouvertes",
      start: "2027-01-31",
      end: "2027-02-01",
      notes: "",
      location: "",
      tentative: false,
      busy: false,
      allDay: true,
    };
    await assert.rejects(
      windowsCall({
        action: "save",
        account: "invalid@example.invalid",
        newCalendar: "Test",
        source: "0".repeat(64),
        events: [valid, { ...valid, end: "2027-02-29" }],
      }),
      /Check the event dates and times/,
    );
  },
);

test(
  "Classic Outlook read and unsaved appointment smoke test",
  { skip: !smoke },
  async () => {
    const { account, calendars } = await windowsCall({ action: "calendars" });
    assert.equal(calendars.filter((c) => c.isDefault).length, 1);
    const calendarId = calendars.find((c) => c.isDefault).id;
    const { events } = await windowsCall({
      action: "read",
      source: randomBytes(32).toString("hex"),
      account,
      calendarId,
    });
    assert.deepEqual(events, []);
    await runBridgeTests("-Smoke");
  },
);
