import type { Draft, Saved } from "../ics.ts";

interface OutlookCalendar {
  id: string;
  name: string;
  isDefault: boolean;
}
interface Group {
  account: string;
  source: string;
}
interface Batch {
  calendarId: string;
  calendarName: string;
  events: Saved[];
}
type Destination =
  | { calendarId: string; newCalendar?: never }
  | { newCalendar: string; calendarId?: never };
export function windowsCall(request: {
  action: "calendars";
  account?: string;
}): Promise<{ account: string; calendars: OutlookCalendar[] }>;
export function windowsCall(request: { action: "message" }): Promise<{
  subject: string;
  body: string;
  received: string;
  messageId: string;
  account: string;
}>;
export function windowsCall(
  request: Group & { action: "read"; calendarId: string },
): Promise<Batch>;
export function windowsCall(
  request: Group & Destination & { action: "save"; events: Draft[] },
): Promise<Batch & { skipped: number }>;
