import assert from "node:assert/strict";
import test from "node:test";
import { makeIcs, type Saved } from "../src/ics.ts";

const zone = "Europe/London";

function entry(changes: Partial<Saved> = {}): Saved {
  return {
    uid: "e56ba931a201",
    title: "Design review",
    start: "2027-06-23T09:30",
    end: "2027-06-23T10:00",
    location: "Studio 3",
    notes: "Bring the annotated designs.",
    allDay: false,
    busy: true,
    tentative: false,
    ...changes,
  };
}

function unfold(text: string) {
  return text.replace(/\r\n[ \t]/g, "");
}

test("represents dates, instants and deadlines without sending invitations", () => {
  const text = makeIcs(
    "Design 2027",
    [
      entry(),
      entry({
        uid: "2",
        start: "2027-01-12T12:00",
        end: "2027-01-12T12:00",
        busy: false,
      }),
      entry({
        uid: "3",
        start: "2027-03-27",
        end: "2027-03-30",
        allDay: true,
        tentative: true,
        busy: false,
      }),
    ],
    zone,
  );
  assert.match(text, /DTSTART:20270623T083000Z\r\nDTEND:20270623T090000Z/);
  assert.match(text, /DTSTART:20270112T120000Z/);
  assert.match(
    text,
    /DTSTART;VALUE=DATE:20270327\r\nDTEND;VALUE=DATE:20270330/,
  );
  assert.ok(text.endsWith("END:VCALENDAR\r\n"));
  assert.match(text, /^X-WR-CALNAME:Design 2027\r$/m);
  assert.doesNotMatch(
    text,
    /^(?:(?:METHOD|ATTENDEE|ORGANIZER|ATTACH)[:;]|BEGIN:VALARM)/m,
  );
  const items = unfold(text).match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) ?? [];
  assert.equal(items.length, 3);
  assert.match(items[0]!, /^TRANSP:OPAQUE/m);
  assert.match(items[1]!, /^TRANSP:TRANSPARENT/m);
  assert.doesNotMatch(items[1]!, /^(?:DTEND|DURATION)[:;]/m);
  assert.match(items[2]!, /^STATUS:TENTATIVE/m);
});

test("uses the supplied zone even when the offset changes the UTC date", () => {
  const when = "2027-05-07T02:15";
  const text = makeIcs(
    "Review",
    [entry({ start: when, end: when })],
    "Asia/Kathmandu",
  );
  assert.match(text, /^DTSTART:20270506T203000Z\r$/m);
});

test("exports only the selected event properties", () => {
  const outlookItem = {
    ...entry(),
    organizer: "example@example.org",
    attendees: ["internal@example.org"],
    source: "mailbox-only",
    body: "mailbox-only",
    attachments: ["mailbox-only.pdf"],
  };
  const text = makeIcs("Review", [outlookItem], zone);
  assert.doesNotMatch(text, /mailbox-only|example\.org/);
});

test("preserves the event UID on export after an Outlook edit", () => {
  const exportOne = (item: Saved) => unfold(makeIcs("Review", [item], zone));
  const first = exportOne(entry());
  const second = exportOne(
    entry({ title: "Review postponed", location: "", notes: "" }),
  );
  const uid = first.match(/^UID:.+/m)?.[0];
  assert.ok(uid);
  assert.equal(uid, second.match(/^UID:.+/m)?.[0]);
  assert.match(second, /^SUMMARY:Review postponed\r$/m);
  assert.doesNotMatch(second, /^(?:DESCRIPTION|LOCATION)[:;]/m);
});

test("folds UTF-8 text and escapes punctuation and CR/LF in all text fields", () => {
  const name = "Year 1, 2; Path\\New\r\nMETHOD:REQUEST";
  const title = "A café, a memo; 漢字 ✨🖋".repeat(20);
  const notes =
    "A\\B; C,D\r\nLine 2\rATTENDEE:mailto:fake@example.org\nBEGIN:VALARM";
  const location = "Building A\r\nORGANIZER:mail@example.org";
  const text = makeIcs(name, [entry({ title, location, notes })], zone);
  assert.doesNotMatch(
    text,
    /(?:^|\r\n)(?:METHOD|ATTENDEE|ORGANIZER):|\r\nBEGIN:VALARM/,
  );
  for (const line of text.split("\r\n")) {
    assert.ok(Buffer.byteLength(line, "utf8") <= 75, line);
    assert.doesNotMatch(line, /[\r\n]/);
  }
  const lines = unfold(Buffer.from(text).toString("utf8")).split("\r\n");
  assert.ok(
    lines.includes("X-WR-CALNAME:Year 1\\, 2\\; Path\\\\New\\nMETHOD:REQUEST"),
  );
  assert.ok(
    lines.includes("SUMMARY:" + "A café\\, a memo\\; 漢字 ✨🖋".repeat(20)),
  );
  assert.ok(
    lines.includes(
      "DESCRIPTION:A\\\\B\\; C\\,D\\nLine 2\\nATTENDEE:mailto:fake@example.org\\nBEGIN:VALARM",
    ),
  );
  assert.ok(lines.includes("LOCATION:Building A\\nORGANIZER:mail@example.org"));
});

test("rejects invalid, ambiguous or incomplete entries before exporting", () => {
  for (const invalid of [
    entry({ title: " \t" }),
    entry({ uid: "one\r\nEND:VEVENT" }),
    entry({ end: "2027-06-23T08:55" }),
    entry({ end: "2027-06-23" }),
    entry({ start: "0000-01-01T00:00" }),
    entry({ start: "2027-02-29T11:00" }),
    entry({ start: "2027-03-28T01:15" }),
    entry({ end: "2027-10-31T01:15" }),
    entry({ allDay: true, start: "2027-03-02", end: "2027-03-02" }),
    entry({ allDay: true, start: "2027-03-02", end: "2027-02-29" }),
  ]) {
    assert.throws(() => makeIcs("Review", [invalid], zone));
  }
  assert.throws(() => makeIcs("Review", [entry(), entry()], zone));
  assert.throws(() => makeIcs("Review", [entry()], "Unknown/Zone"));
  assert.throws(() =>
    makeIcs("Review", [entry({ end: "9999-12-31T23:45" })], "America/Toronto"),
  );
  assert.throws(() => makeIcs("Review", [], zone));
});
