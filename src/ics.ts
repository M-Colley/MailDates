import { Temporal } from "@js-temporal/polyfill";
import ical, {
  escape as escapeText,
  ICalEventBusyStatus,
  ICalEventStatus,
  ICalEventTransparency,
} from "ical-generator";

/**
 * All-day events use calendar dates and an exclusive end date.
 * Timed events use local wall times with minute precision.
 */
export type Draft = {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
  tentative: boolean;
  busy: boolean;
};

/** uid is a stable opaque key assigned by MailDates. */
export type Saved = Draft & { uid: string };

function text(value: string): string {
  if (typeof value !== "string") throw new TypeError("Expected calendar text.");
  return value
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/\p{Cs}/gu, "\uFFFD");
}

function asDate(value: string, allDay: boolean, timeZone: string): Date {
  const pattern = allDay
    ? /^\d{4}-\d{2}-\d{2}$/
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (
    typeof value !== "string" ||
    !pattern.test(value) ||
    value.startsWith("0000")
  ) {
    throw new RangeError("Check the calendar date and time format.");
  }
  if (allDay) {
    // ical-generator reads the UTC date fields when serializing a DATE.
    return new Date(Temporal.PlainDate.from(value).toString());
  }
  try {
    const instant = Temporal.PlainDateTime.from(value).toZonedDateTime(
      timeZone,
      {
        disambiguation: "reject",
      },
    );
    const date = new Date(instant.epochMilliseconds);
    if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
      throw new RangeError("UTC conversion leaves the four-digit year range.");
    }
    return date;
  } catch (cause) {
    throw new RangeError(
      "Check the local date, time and time zone. A clock change may make the time ambiguous.",
      { cause },
    );
  }
}

/** Serialize the selected, freshly read Outlook events as a calendar snapshot. */
export function makeIcs(
  name: string,
  events: Saved[],
  timeZone: string,
): string {
  const calendarName = text(name).trim();
  if (!calendarName) throw new Error("Enter a calendar name.");
  if (!events.length) throw new Error("Select at least one event to export.");
  const calendar = ical({
    // The library escapes event text itself and writes the calendar name verbatim.
    name: escapeText(calendarName, false),
    prodId: { company: "MailDates", product: "Outlook" },
    scale: "GREGORIAN",
  });
  const seen = new Set<string>();
  for (const item of events) {
    const summary = text(item.title).trim();
    if (!summary) throw new Error("Each event needs a title.");
    if (
      typeof item.uid !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(item.uid) ||
      seen.has(item.uid)
    ) {
      throw new Error("Each event needs a unique identifier.");
    }
    seen.add(item.uid);
    const start = asDate(item.start, item.allDay, timeZone);
    const end = asDate(item.end, item.allDay, timeZone);
    if (end < start || (item.allDay && end.getTime() === start.getTime())) {
      throw new RangeError("Check the end date and time of each event.");
    }
    calendar.createEvent({
      id: "maildates-" + item.uid,
      summary,
      start,
      // A timed event without DTEND or DURATION is an instant under RFC 5545.
      end: end > start ? end : null,
      allDay: item.allDay,
      location: text(item.location) || null,
      description: text(item.notes) || null,
      status: item.tentative
        ? ICalEventStatus.TENTATIVE
        : ICalEventStatus.CONFIRMED,
      transparency: item.busy
        ? ICalEventTransparency.OPAQUE
        : ICalEventTransparency.TRANSPARENT,
      busystatus: item.busy
        ? ICalEventBusyStatus.BUSY
        : ICalEventBusyStatus.FREE,
    });
  }
  return calendar.toString() + "\r\n";
}
