import assert from "node:assert/strict";
import test from "node:test";
import { anchors } from "../src/anchors.ts";

const received = "2026-12-16";

test("retains separate deadlines, a proposed week, a superseded date and uncertain months", () => {
  const body = [
    "Date: Monday, 14 December 2026 at 17:08",
    "Subject: Admissions for 2027",
    "1. Bursaries",
    "The usual deadline is 1 February. The committee met last year.",
    "2. Fellowships",
    "Fellows start on 1 October 2027.",
    "3. Grants",
    "Here is the suggested procedure.",
    "1. Send recommendations by 9am on Monday 25 January.",
    "2. Score applications during the week of January 25 so that we can meet the faculty deadline first thing on Monday 1st February. The earlier email gave a deadline of 27 January but we have moved it back.",
    "3. After funding outcomes are known in May, we will allocate reserves.",
  ].join("\n");
  const dates = anchors(body, received, "Admissions");
  assert.deepEqual(
    dates.map((a) => [a.start, a.end, a.tentative, a.obsolete]),
    [
      ["2027-02-01", "2027-02-02", true, false],
      ["2027-10-01", "2027-10-02", false, false],
      ["2027-01-25T09:00", "2027-01-25T09:00", true, false],
      ["2027-01-25", "2027-02-01", true, false],
      ["2027-02-01", "2027-02-02", false, false],
      ["2027-01-27", "2027-01-28", false, true],
      ["2027-05-01", "2027-05-02", true, false],
    ],
  );
  assert.equal(dates[0].section, "Bursaries");
  assert.equal(dates[4].section, "Grants");
  assert.match(dates[4].quote, /first thing/);
  assert.equal(dates[6].month, true);
  for (const date of dates) assert.ok(body.includes(date.quote));
});

test("recognises a timeline, keeps the parent event and applies inclusive date ranges", () => {
  const body = [
    "Please submit your projects by Wednesday, 6 January.",
    "Project applications for 2027",
    "Project timeline:",
    "- **6 January**: Submit project proposals.",
    "- **20 January:** Open afternoon.",
    "Time: 13:00–17:00",
    "Location: G12, 88 High Street",
    "Agenda: 13:00–14:00 Opening. 14:00–17:00 Presentations.",
    "Until 5 February, 12:00 (noon): Register preferences.",
    "22 February to 7 May: Meet in groups 1-3 times.",
    "From 10 May: Arrange 6-8 follow-ups.",
    "11 August at noon: Final submission.",
  ].join("\n");
  const dates = anchors(body, received, "Projects");
  assert.deepEqual(
    dates.map((a) => [a.start, a.end]),
    [
      ["2027-01-06", "2027-01-07"],
      ["2027-01-20T13:00", "2027-01-20T17:00"],
      ["2027-02-05T12:00", "2027-02-05T12:00"],
      ["2027-02-22", "2027-05-08"],
      ["2027-05-10", "2027-05-11"],
      ["2027-08-11T12:00", "2027-08-11T12:00"],
    ],
  );
  assert.equal(dates[1].location, "G12, 88 High Street");
  assert.equal(dates[2].location, "");
  assert.match(dates[0].quote, /proposals/);
  for (const date of dates) assert.ok(body.includes(date.quote));
});

test("uses UK numeric dates and programme years, while respecting an explicit date", () => {
  const dates = anchors(
    "Exam on 03/07.\nReview on 2 August 2029.\nFeedback on 18 March.",
    "2026-05-01",
    "2028 assessment",
  );
  assert.deepEqual(
    dates.map((a) => a.start),
    ["2028-07-03", "2029-08-02", "2028-03-18"],
  );
  const [week] = anchors(
    "Week beginning 27 December: Preparation.",
    received,
    "Calendar 2027",
  );
  assert.equal(week.end, "2028-01-03");
});

test("marks the old deadline and preserves the replacement time", () => {
  const dates = anchors(
    "The session moved from 27 January at 12:30 to 1 February at 13:30.",
    received,
    "Meetings",
  );
  assert.deepEqual(
    dates.map((a) => [a.start, a.obsolete]),
    [
      ["2027-01-27T12:30", true],
      ["2027-02-01T13:30", false],
    ],
  );
  const replacement = anchors(
    "Submit on 12 April instead of 8 April.",
    received,
    "",
  );
  assert.deepEqual(
    replacement.map((a) => a.obsolete),
    [false, true],
  );
});

test("keeps the received date as the reference for relative schedules", () => {
  const [tomorrow] = anchors("Report by tomorrow at noon.", received, "");
  assert.equal(tomorrow.start, "2026-12-17T12:00");
  assert.deepEqual(
    anchors(
      "We may review last year’s proposals. Please allow a week.\nRoom 3.14, 2nd floor.",
      received,
      "",
    ),
    [],
  );
});

test("links a date in the subject to the time and venue in the body", () => {
  const dates = anchors(
    "Time: 09:00-10:30\nVenue: Green Hall",
    received,
    "Workshop on 18 June",
  );
  assert.equal(dates.length, 1);
  assert.equal(dates[0].start, "2027-06-18T09:00");
  assert.equal(dates[0].end, "2027-06-18T10:30");
  assert.equal(dates[0].location, "Green Hall");
});

test("keeps noon, named months and weeks separate from greetings and signatures", () => {
  const dates = anchors(
    "Dear June,\nSend by 8 April, 12 noon.\nWe meet in the week beginning 12 April.\nWe may know the results by May.\nBest wishes,\nApril",
    received,
    "Meetings",
  );
  assert.deepEqual(
    dates.map((a) => a.start),
    ["2027-04-08T12:00", "2027-04-12", "2027-05-01"],
  );
  assert.equal(dates[1].end, "2027-04-19");
  assert.equal(dates[2].month, true);
});

test("first thing keeps the specified day and original evidence", () => {
  for (const body of [
    "Send the form by 14 June, first thing.",
    "First thing on 14 June.",
    "Send it on 14 June, first thing. Meet on 19 June.",
  ]) {
    const rows = anchors(body, received, "Forms 2027");
    assert.equal(rows[0].start, "2027-06-14");
    assert.match(rows[0].quote, /first thing/i);
    assert.ok(body.includes(rows[0].quote));
    if (body.includes("19 June")) assert.equal(rows[1].start, "2027-06-19");
  }
});
