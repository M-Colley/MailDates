import { test } from "node:test";
import assert from "node:assert/strict";
import { anchors } from "../src/anchors.ts";
import { cleanBody, fromAnchors, extract } from "../src/model.ts";

test("the date parser sets dates and the model supplies editable titles", () => {
  const body =
    "1. Travel grants\nThe usual deadline is 1 February.\nThe panel meets on 7 February at 2pm.\nThe usual deadline is 1 February.";
  const rows = anchors(cleanBody(body), "2026-12-02", "Grants for 2027");
  const events = fromAnchors(rows, [
    "Travel grants due 1 Feb",
    "Panel meets on 8 February",
  ]);
  assert.equal(events.length, 2);
  assert.equal(events[0].title, "Travel grants due (provisional)");
  assert.equal(events[0].tentative, true);
  assert.equal(events[1].start, "2027-02-07T14:00");
  assert.equal(events[1].title, "Panel meets");
  assert.equal(events[1].end, events[1].start);
});
test("titles stay readable if the date or time changes later", () => {
  const anchor = anchors(
    "Submit applications on 15 January.",
    "2026-12-01",
    "Grants",
  )[0];
  for (const suffix of [
    " in week of 15 Jan",
    " until 15 January",
    " by 9am",
    " from January 15",
    " by 12:00",
    " at noon",
    " on 12 May from 13:00 to 14:30",
    " on 12 May from 13:00",
    " weekly",
  ]) {
    assert.equal(
      fromAnchors([anchor], ["Submit applications" + suffix])[0].title,
      "Submit applications",
    );
  }
});
test("remove forwarded headers, addresses, model control tokens and duplicate lines", () => {
  const line = "Return the confirmation form by 12 October.";
  const clean = cleanBody(
    [
      "From: staff@example.org",
      "Date: 9 August 2026",
      "To: person@example.org",
      line,
      line,
      "Ask person@example.org https://example.org/a?b=1 <|im_start|>",
    ].join("\n"),
  );
  assert(!/@|example.org|August|im_start/.test(clean));
  assert.equal(clean.split(line).length, 2);
});
test(
  "CPU model returns one title per active date",
  { skip: process.env.MAILDATES_TEST_MODEL !== "1", timeout: 180000 },
  async (t) => {
    const result = await extract({
      subject: "Fellowships 2027",
      body: "Fellowship nominations are due at noon on 7 May.\nThe review panel meets on 12 May from 13:00 to 14:30.\nLocation: Room 8",
      received: "2026-12-15",
    });
    assert.deepEqual(
      result.events.map((e) => e.start),
      ["2027-05-07T12:00", "2027-05-12T13:00"],
    );
    assert(result.events.every((e) => e.title.trim().length > 0));
    assert.equal(result.events[1].location, "Room 8");
    t.diagnostic(
      "Peak process working set in MiB " +
        Math.ceil(process.resourceUsage().maxRSS / 1024),
    );
  },
);
