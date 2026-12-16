import { createHash } from "node:crypto";
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { extract, installed, activeModel } from "./model.ts";
import { makeIcs, type Saved } from "./ics.ts";
import { windowsCall } from "./windows/outlook.mjs";

export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const limit = z.string().trim().min(1).max(250);
const key = z.string().regex(/^[a-f0-9]{64}$/);
const account = z.string().trim().min(3).max(320);
const item = z
  .object({
    title: limit,
    start: z.string().max(16),
    end: z.string().max(16),
    allDay: z.boolean(),
    location: z.string().max(250),
    notes: z.string().max(4000),
    busy: z.boolean(),
    tentative: z.boolean(),
  })
  .strict();
const group = z.object({
  id: key,
  source: key,
  label: limit,
  account,
  calendarId: z.string().min(1).max(2048),
  calendarName: limit,
  count: z.number(),
  date: z.string(),
});
export type Group = z.infer<typeof group>;
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("message") }),
  z.object({ action: z.literal("calendars"), account: account.optional() }),
  z.object({
    action: z.literal("extract"),
    subject: z.string().max(1000),
    body: z.string().trim().min(1).max(300000),
    received: z.iso.date(),
    messageId: z.string().max(4000),
  }),
  z.object({
    action: z.literal("save"),
    source: key,
    label: limit,
    account,
    calendarId: z.string().min(1).max(2048).optional(),
    newCalendar: z.string().trim().min(1).max(100).optional(),
    events: z.array(item).min(1).max(100),
  }),
  z.object({ action: z.literal("read"), id: key }),
  z.object({
    action: z.literal("export"),
    id: key,
    version: key,
    selected: z.array(key).min(1).max(100),
    includeNotes: z.boolean(),
    includeLocations: z.boolean(),
  }),
]);
export type Request = z.input<typeof input>;
export type Result = {
  group: Group;
  events: Saved[];
  version: string;
  skipped?: number;
};
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function snapshot(row: Group, list: Saved[], skipped?: number): Result {
  const events = list.map((e) => ({ ...e, uid: hash(e.uid) }));
  return { group: row, events, version: hash(JSON.stringify(events)), skipped };
}

export function service(
  dir = join(import.meta.dirname, "../data"),
  outlook = windowsCall,
  model = extract,
) {
  const file = join(dir, "groups.json");
  const history = () =>
    existsSync(file)
      ? z.array(group).parse(JSON.parse(readFileSync(file, "utf8")))
      : [];
  function remember(row: Group) {
    const groups = [row, ...history().filter((g) => g.id !== row.id)];
    mkdirSync(dir, { recursive: true });
    writeFileSync(file + ".tmp", JSON.stringify(groups), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }
  return async (raw: unknown, signal?: AbortSignal) => {
    const args = input.safeParse(raw);
    if (!args.success)
      throw Error("Check your email, calendar, event titles and dates.");
    const data = args.data;
    switch (data.action) {
      case "status":
        return {
          zone,
          installed: installed(),
          modelName: activeModel.name,
          groups: history(),
        };
      case "message":
        return outlook({ action: "message" });
      case "calendars":
        return outlook(data);
      case "extract": {
        const source = hash(
          "maildates/v1\n" +
            (data.messageId.trim() || data.subject + "\n" + data.body),
        );
        return { ...(await model(data, signal)), source };
      }
      case "save": {
        const { calendarId, newCalendar, source, account, events, label } =
          data;
        if (!!calendarId === !!newCalendar) throw Error("Choose one calendar.");
        // Ensure every candidate can also be exported before starting the write.
        makeIcs(
          label,
          events.map((e, i) => ({ ...e, uid: String(i) })),
          zone,
        );
        mkdirSync(dir, { recursive: true });
        history();
        const saved = await outlook({
          action: "save",
          account,
          source,
          events,
          ...(calendarId ? { calendarId } : { newCalendar: newCalendar! }),
        });
        const row = group.parse({
          id: hash(account + ":" + saved.calendarId + ":" + source),
          account,
          calendarId: saved.calendarId,
          calendarName: saved.calendarName,
          source,
          count: saved.events.length,
          label,
          date: new Date().toISOString(),
        });
        remember(row);
        return snapshot(row, saved.events, saved.skipped);
      }
      case "read":
      case "export": {
        const row = history().find((g) => g.id === data.id);
        if (!row) throw Error("This event group is missing. Reload MailDates.");
        const saved = await outlook({
          action: "read",
          account: row.account,
          source: row.source,
          calendarId: row.calendarId,
        });
        const current = snapshot(
          {
            ...row,
            calendarName: saved.calendarName,
            count: saved.events.length,
          },
          saved.events,
        );
        if (data.action === "read") return current;
        if (current.version !== data.version)
          throw Error(
            "Outlook changed since your last review. Refresh from Outlook and check the events again.",
          );
        const selected = current.events
          .filter((e) => data.selected.includes(e.uid))
          .map((e) => ({
            ...e,
            notes: data.includeNotes ? e.notes : "",
            location: data.includeLocations ? e.location : "",
          }));
        if (selected.length !== data.selected.length)
          throw Error("Refresh from Outlook before exporting.");
        return { ics: makeIcs(row.label, selected, zone) };
      }
    }
  };
}
