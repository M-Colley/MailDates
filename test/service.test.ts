import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { hash, service, type Result } from "../src/api.ts";
import type { Draft, Saved } from "../src/ics.ts";
import { handler } from "../src/server.ts";

const message = {
  account: "research@example.org",
  messageId: "<private-message@example.org>",
  received: "2026-12-16",
  subject: "Confidential funding update",
  body: "Internal review. A correction follows.",
};
const deadline: Draft = {
  title: "Nominations",
  start: "2027-01-25T09:00",
  end: "2027-01-25T09:00",
  allDay: false,
  location: "Room A",
  notes: "Private notes",
  busy: false,
  tentative: true,
};
const drafts = [
  deadline,
  {
    ...deadline,
    title: "Scoring week",
    allDay: true,
    start: "2027-01-25",
    end: "2027-02-01",
  },
];
const save = {
  action: "save",
  source: hash("maildates/v1\n" + message.messageId),
  label: "Funding 2027",
  account: message.account,
  newCalendar: "Scholarships",
  events: drafts,
};

type Bridge = NonNullable<Parameters<typeof service>[1]>;
type BridgeInput = {
  action: "message" | "calendars" | "read" | "save";
  account?: string;
  source?: string;
  events?: Draft[];
  calendarId?: string;
  newCalendar?: string;
};

function fixture(t: TestContext) {
  const dir = mkdtempDisposableSync(join(tmpdir(), "maildates-test-"));
  t.after(() => dir.remove());
  const calls: string[] = [];
  const batch = {
    calendarId: "folder01",
    calendarName: "Scholarships",
    events: [] as Saved[],
  };
  const outlook = (async (input: BridgeInput) => {
    calls.push(input.action);
    if (input.action === "message") return message;
    if (input.action === "calendars")
      return { account: message.account, calendars: [] };
    assert.equal(input.account, message.account);
    assert.equal(input.source, save.source);
    if (input.action === "read") {
      assert.equal(input.calendarId, batch.calendarId);
      return structuredClone(batch);
    }
    assert.equal(
      input.newCalendar ?? input.calendarId,
      input.newCalendar ? batch.calendarName : batch.calendarId,
    );
    const skipped = batch.events.length;
    if (!skipped) {
      batch.events = input.events!.map((draft, n) => ({
        ...draft,
        uid: "raw-outlook-id-" + n,
      }));
    }
    return { ...structuredClone(batch), skipped };
  }) as Bridge;
  const open = () =>
    service(dir.path, outlook, async (email, signal) => {
      assert.equal(email.body, message.body);
      assert.equal(signal?.aborted, false);
      calls.push("extract");
      return { events: structuredClone(drafts), warnings: [] };
    });
  return { open, calls, batch, dir: dir.path };
}

function exportOne({ group, events, version }: Result) {
  return {
    action: "export",
    id: group.id,
    version,
    selected: [events[0].uid],
    includeNotes: false,
    includeLocations: false,
  };
}

test("message extraction waits for save and the group index survives restart", async (t) => {
  const { open, calls, dir } = fixture(t);
  const run = open();
  const email = await run({ action: "message" });
  assert.deepEqual(email, message);
  const preview = await run(
    { action: "extract", ...email },
    new AbortController().signal,
  );
  assert.ok("source" in preview);
  assert.equal(preview.source, save.source);
  assert.deepEqual(calls, ["message", "extract"]);
  const result = await run({
    ...save,
    events: preview.events,
    source: preview.source,
  });
  assert.ok("group" in result);
  assert.equal(result.group.count, 2);
  assert.equal(result.events[0].uid, hash("raw-outlook-id-0"));
  assert.equal(result.skipped, 0);
  const index = readFileSync(join(dir, "groups.json"), "utf8");
  for (const secret of [
    message.body,
    message.messageId,
    message.subject,
    deadline.notes,
    deadline.title,
    "raw-outlook-id-0",
  ]) {
    assert.equal(index.includes(secret), false);
  }
  const reopened = open();
  const retry = await reopened({
    ...save,
    newCalendar: undefined,
    calendarId: result.group.calendarId,
  });
  assert.ok("group" in retry);
  assert.equal(retry.skipped, 2);
  assert.equal(retry.version, result.version);
  const status = await reopened({ action: "status" });
  assert.ok("groups" in status);
  assert.deepEqual(status.groups, [retry.group]);
});

test("export rechecks the current Outlook version and respects event and field selection", async (t) => {
  const { open, batch, calls } = fixture(t);
  const saved = await open()(save);
  assert.ok("group" in saved);
  const run = open();
  batch.calendarName = "Renamed calendar";
  Object.assign(batch.events[0], {
    title: "Updated nominations",
    start: "2027-01-26T09:00",
    end: "2027-01-26T09:00",
    location: "Room B",
    notes: "Revised private notes",
  });
  await assert.rejects(run(exportOne(saved)), /Outlook changed/);
  const current = await run({ action: "read", id: saved.group.id });
  assert.ok("group" in current);
  assert.equal(current.group.calendarName, "Renamed calendar");
  assert.equal(current.events[0].uid, saved.events[0].uid);
  assert.equal(current.events[0].start, "2027-01-26T09:00");
  assert.notEqual(current.version, saved.version);
  const args = exportOne(current);
  for (const [includeNotes, includeLocations] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ]) {
    const exported = await run({ ...args, includeNotes, includeLocations });
    assert.ok("ics" in exported && typeof exported.ics === "string");
    const text = exported.ics.replace(/\r\n /g, "");
    assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 1);
    assert.match(text, /SUMMARY:Updated nominations/);
    assert.ok(text.includes("UID:maildates-" + current.events[0].uid));
    assert.equal(text.includes("Revised private notes"), includeNotes);
    assert.equal(text.includes("Room B"), includeLocations);
    assert.doesNotMatch(
      text,
      /Scoring week|raw-outlook-id|example\.org|ATTENDEE:|ORGANIZER:/,
    );
  }
  assert.deepEqual(calls, ["save", ...Array(6).fill("read")]);
  for (const selected of [
    [hash("unrelated")],
    [...args.selected, ...args.selected],
  ]) {
    await assert.rejects(run({ ...args, selected }), /Refresh from Outlook/);
  }
  batch.events.splice(0, 1);
  await assert.rejects(run(args), /Outlook changed/);
});

test("malformed batches and unknown groups cause no mailbox calls", async (t) => {
  const { open, calls } = fixture(t);
  const run = open();
  for (const bad of [
    null,
    { action: "send" },
    { action: "read", id: hash("unknown") },
    { ...save, calendarId: "also an existing calendar" },
    { ...save, newCalendar: undefined },
    { ...save, events: [] },
    { ...save, source: "invalid" },
    {
      ...save,
      events: [...drafts, { ...deadline, attendees: ["nobody@example.org"] }],
    },
    {
      ...save,
      events: [...drafts, { ...deadline, start: "2027-02-29T12:00" }],
    },
    { ...save, events: [{ ...deadline, end: "2027-01-25T08:30" }] },
  ])
    await assert.rejects(run(bad));
  assert.deepEqual(calls, []);
});

test("the loopback API checks its origin, host, custom header and content type before processing", async (t) => {
  const { open, calls } = fixture(t);
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server[Symbol.asyncDispose]());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  server.on("request", handler(origin, open()));
  function post(headers: IncomingHttpHeaders, body = '{"action":"message"}') {
    return new Promise<{
      code: number;
      body: string;
      headers: IncomingHttpHeaders;
    }>((resolve, reject) => {
      const req = request(
        origin + "/api",
        {
          method: "POST",
          headers: {
            origin,
            "x-maildates": "1",
            "content-type": "application/json",
            ...headers,
          },
        },
        (response) => {
          let text = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            text += chunk;
          });
          response.on("end", () =>
            resolve({
              code: response.statusCode!,
              body: text,
              headers: response.headers,
            }),
          );
          response.on("error", reject);
        },
      );
      req.on("error", reject);
      req.end(body);
    });
  }
  for (const headers of [
    { origin: "https://example.org" },
    { origin: "null" },
    { host: "example.org" },
    { "x-maildates": "" },
    { "content-type": "text/plain" },
  ]) {
    const denied = await post(headers);
    assert.equal(denied.code, 403);
    assert.equal(denied.headers["access-control-allow-origin"], undefined);
    assert.equal(denied.body.includes(message.body), false);
  }
  const invalid = await post({}, '{"action": "private body"');
  assert.equal(invalid.code, 400);
  assert.doesNotMatch(invalid.body, /private body/);
  assert.equal((await post({}, " ".repeat(2_000_001))).code, 413);
  assert.deepEqual(calls, []);
  const result = await post({});
  assert.equal(result.code, 200);
  assert.equal(result.headers["cache-control"], "no-store");
  assert.deepEqual(JSON.parse(result.body), message);
  assert.deepEqual(calls, ["message"]);
});
