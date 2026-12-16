import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { handler } from "../src/server.ts";

test(
  "Email, direct save, refresh, selective ICS download and narrow task pane",
  { skip: !process.env.MAILDATES_BROWSER },
  async (t) => {
    const dir = process.env.MAILDATES_SCREENSHOTS;
    const groups = [];
    const draft = {
      start: "2027-01-25T09:00",
      end: "2027-01-25T09:00",
      title: "Scholarship nominations due",
      notes: "Private draft",
      tentative: true,
      allDay: false,
      location: "",
      busy: false,
      evidence:
        "Graduate tutors should nominate their candidates by 09:00 on 25 January.",
    };
    const period = {
      ...draft,
      allDay: true,
      start: "2027-01-25",
      end: "2027-02-01",
      title: "Application scoring week",
      evidence: "Tutors score applications during the week of 25 January.",
    };
    const final = {
      ...draft,
      allDay: true,
      start: "2027-02-01",
      end: "2027-02-02",
      title: "Faculty shortlist due",
      tentative: false,
    };
    const events = [draft, period, final];
    let called = false;
    const run = async (req) => {
      switch (req.action) {
        case "status":
          return { installed: true, zone: "Europe/London", groups };
        case "message":
          return {
            messageId: "item",
            account: "user@example.invalid",
            received: "2026-12-14",
            subject: "PhD scholarships 2027",
            body: "Graduate tutors should nominate their candidates by 09:00 on 25 January. Tutors score applications during the week of 25 January. The faculty shortlist is due on 1 February.",
          };
        case "extract":
          assert.equal(req.messageId, "");
          return { events, warnings: [], source: "x" };
        case "calendars":
          return {
            account: "user@example.invalid",
            calendars: [{ id: "primary", isDefault: true, name: "Calendar" }],
          };
        case "save": {
          assert.equal(req.calendarId, "primary");
          assert.equal(req.events.length, 2);
          assert.equal(req.events[0].title, "Tutor nominations");
          assert(!("evidence" in req.events[0]));
          called = true;
          groups.push({
            id: "1",
            label: req.label,
            calendarName: "Calendar",
            date: "2027-01-01",
          });
          return {
            group: groups[0],
            events: req.events.map((e, i) => ({ ...e, uid: String(i) })),
            version: "1",
          };
        }
        case "read":
          return {
            group: groups[0],
            events: [
              { ...draft, title: "Revised by supervisor", uid: "0" },
              { ...period, uid: "1" },
            ],
            version: "2",
          };
        case "export":
          assert.deepEqual(req.selected, ["0"]);
          assert.equal(req.version, "2");
          assert.equal(req.includeNotes, false);
          assert.equal(req.includeLocations, false);
          return { ics: "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n" };
        default:
          throw Error("Unexpected action");
      }
    };
    let origin = "";
    const server = createServer((req, res) => handler(origin, run)(req, res));
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    origin = "http://127.0.0.1:" + server.address().port;
    const browser = await chromium.launch({
      channel: process.env.MAILDATES_BROWSER,
      headless: true,
    });
    t.after(() => browser.close());
    const p = await browser.newPage({ viewport: { width: 750, height: 900 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(5500);
    const click = (act) => p.click('[data-act="' + act + '"]');
    const photo = async (name) => {
      if (dir) {
        await mkdir(dir, { recursive: true });
        await p.screenshot({ path: dir + "/" + name + ".png", fullPage: true });
      }
    };
    await p.goto(origin);
    await p.waitForSelector("textarea");
    await photo("home");
    await click("load");
    await p.waitForSelector("textarea");
    await p.fill("[data-key=subject]", "PhD scholarships 2027 (edited)");
    await click("extract");
    await p.waitForSelector(".event");
    assert(!called);
    await p.setViewportSize({ width: 340, height: 780 });
    await photo("review");
    await p.locator(".head").first().click();
    await photo("details");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.fill("input[data-key=title]", "Tutor nominations");
    await click("done");
    await p.locator("[data-key=selected]").last().uncheck();
    await click("save");
    await p.waitForSelector("[data-act=reload]");
    assert(called);
    await p.locator("[data-key=includeLocations]").uncheck();
    await click("reload");
    await p.getByText("Revised by supervisor").waitFor();
    await p.locator("[data-key=selected]").last().uncheck();
    const download = p.waitForEvent("download");
    await click("download");
    const file = await download;
    assert.equal(
      file.suggestedFilename(),
      "PhD scholarships 2027 (edited).ics",
    );
    assert.match(await readFile(await file.path(), "utf8"), /VCALENDAR/);
    await click("history");
    await click("read");
    await p.getByText("Revised by supervisor").waitFor();
    await photo("saved");
    await p.route("https://appsforoffice.microsoft.com/**", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
          const host = { host: 'Outlook' };
          let pending;
          window.Office = {
            onReady() {
              if (location.search !== '?slow') return Promise.resolve(host);
              return pending ??= new Promise(resolve => {
                window.finishOffice = () => resolve(host);
              });
            },
            HostType: { Outlook: 'Outlook' },
            CoercionType: { Text: 1 },
            AsyncResultStatus: { Succeeded: 1 },
            context: { mailbox: {
              item: {
                subject: 'Committee calendar',
                internetMessageId: 'id',
                dateTimeCreated: new Date(2027, 0, 6),
                body: { getAsync: (_, cb) => cb({status: 1, value: 'Meeting on 12 January'}) },
              },
              userProfile: { emailAddress: 'user@example.invalid' },
            }},
          };`,
      }),
    );
    await p.goto(origin + "/taskpane.html");
    await p.waitForSelector("textarea");
    assert.equal(await p.inputValue("textarea"), "Meeting on 12 January");
    assert.equal(
      await p.getByLabel("Reference date").inputValue(),
      "2027-01-06",
    );
    await photo("pane");

    // Advance the startup timeout without a real six-second delay.
    await p.clock.install();
    await p.goto(origin + "/taskpane.html?slow");
    await p.waitForFunction(() => typeof window.finishOffice === "function");
    await p.clock.fastForward(6100);
    const alert = p.getByRole("alert");
    await alert.waitFor();
    assert.match(await alert.innerText(), /Reload email/);
    await p.fill("textarea", "Manual entry");
    await p.evaluate(() => window.finishOffice());
    assert.equal(await p.inputValue("textarea"), "Manual entry");
    await click("load");
    await p.waitForSelector("textarea");
    assert.equal(await p.inputValue("textarea"), "Meeting on 12 January");
    assert.equal(await alert.isVisible(), false);
    assert.deepEqual(errors, []);
  },
);
