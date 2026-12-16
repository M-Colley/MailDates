import {
  createIcons,
  Mail,
  Clock,
  CalendarDays,
  ArrowRight,
  ArrowLeft,
  Check,
  CalendarCheck,
  Plus,
  RefreshCw,
  Download,
  ShieldCheck,
  ChevronDown,
  History,
  CalendarPlus,
  LoaderCircle,
  Inbox,
  FileDown,
  Cpu,
  X,
  Monitor,
  LockKeyhole,
  ChevronRight,
} from "lucide";
import type { Group, Request, Result } from "./api.ts";
import type { Draft, Saved } from "./ics.ts";

const app = document.querySelector<HTMLElement>("#app")!;
const pane = app.dataset.pane === "true";
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const html = (s: unknown) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const icon = (name: string) => `<i data-lucide="${name}"></i>`;
const day = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
const shift = (s: string, n: number) => {
  const date = new Date(s.slice(0, 10) + "T12:00");
  date.setDate(date.getDate() + n);
  return day(date);
};
const nice = (
  s: string,
  opts: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
  },
) => new Date(s.slice(0, 10) + "T12:00").toLocaleDateString("en-GB", opts);
const input = (
  key: string,
  label: string,
  value: string,
  type = "text",
  max = 250,
) =>
  `<label>${label}<input type="${type}" data-key="${key}" value="${html(value)}" maxlength="${max}" ${["title", "start", "end"].includes(key) ? "required" : ""}></label>`;
const btn = (action: string, text: string, symbol: string, cls = "sub") =>
  `<button type="button" class="${cls}" data-act="${action}">${icon(symbol)}${html(text)}</button>`;
const option = (key: string, text: string, on: boolean) =>
  `<label class="tick"><input data-key="${key}" type="checkbox" ${on ? "checked" : ""}>${html(text)}</label>`;
const errorBox = () =>
  `<div id="error" role="alert" tabindex="-1" hidden></div>`;
const emptyMail = () => ({
  subject: "",
  body: "",
  received: day(new Date()),
  messageId: "",
  account: "",
});
type View = "home" | "review" | "history" | "export";
type Pick = Draft & { evidence?: string; selected: boolean };
type Cal = { id: string; name: string; isDefault: boolean };
let mail = emptyMail(),
  view: View = "home",
  data: {
    groups: Group[];
    installed: boolean;
    zone: string;
    modelName?: string;
  } = {
    groups: [],
    installed: false,
    zone: "",
  };
let draft: Pick[] = [],
  warnings: string[] = [],
  source = "",
  label = "",
  dest = "",
  newCalendar = "",
  account = "",
  calendars: Cal[] = [];
let saved: Result,
  included = new Set<string>(),
  includeNotes = false,
  includeLocations = true;
let working = "",
  message = "",
  error = "";
let abort: AbortController | undefined;
let expanded = -1;
async function call<T>(req: Request, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-MailDates": "1" },
    body: JSON.stringify(req),
    signal,
  });
  const json = await response.json();
  if (!response.ok) throw Error(json.error || "Try again.");
  return json;
}
async function job(title: string, fn: () => Promise<void>, cancel = false) {
  if (working) return;
  working = title;
  message = "";
  error = "";
  if (cancel) abort = new AbortController();
  draw();
  try {
    await fn();
  } catch (e) {
    error = abort?.signal.aborted
      ? ""
      : e instanceof Error
        ? e.message
        : "Try again.";
  } finally {
    working = "";
    abort = undefined;
    draw();
    if (error) $("#error")?.focus();
    else window.scrollTo(0, 0);
  }
}
function mailPane() {
  return `<section class="lead">
<h1>Find dates in an email</h1><p>Review the events, save them to Outlook and export your edits when you’re ready.</p>
</section>
<section class="panel form">
<div class="bar"><h2>${icon("mail")} Email</h2>${btn("load", pane ? "Reload email" : "Use Outlook selection", "inbox", "link")}</div>
${!pane ? '<p class="small">Select a message in classic Outlook, or paste the email below.</p>' : ""}
${input("subject", "Subject", mail.subject, "text", 1000)}
<label>Message<textarea data-key="body" rows="8" maxlength="300000" placeholder="Paste the email with dates and deadlines here…" spellcheck="false">${html(mail.body)}</textarea></label>
<div class="pair align">${input("received", pane ? "Reference date" : "Received", mail.received, "date")}${btn("clear", "Clear", "x", "link")}</div>
${pane ? '<p class="small">Check the reference date for phrases like “tomorrow”. Outlook supplies the item creation date.</p>' : ""}
</section>
${errorBox()}
<div class="foot">${btn("extract", "Find dates", "calendar-days", "main")}<div class="meta">${icon("shield-check")}<span>${html(data.modelName ?? "The local model")} runs on this computer. The model receives no attachments.</span></div></div>`;
}
function review() {
  return `<button class="link back" data-act="home">${icon("arrow-left")} Email</button>
 <h1>Review dates</h1><p>Compare each date with the email. Edit a suggestion or clear its checkbox to skip it.</p>
 ${warnings.map((w) => `<div class="alert">${html(w)}</div>`).join("")}
 <details class="original"><summary>View original message</summary><pre>${html(mail.body)}</pre></details>
 <div class="bar"><h2 id="count">${draft.filter((d) => d.selected).length} of ${draft.length} selected</h2>${btn("add", "Add date", "plus", "link")}</div>
 <section class="events">${draft.map((e, i) => card(e, i)).join("") || "<p>No dates found. Add a date or edit the email and try again.</p>"}</section>
 <section class="panel form"><h2>${icon("calendar-plus")} Save to Outlook</h2>
 ${input("label", "Group name for later export", label)}
 ${
   calendars.length
     ? `<label>Calendar<select data-key="dest">${calendars.map((c) => `<option value="${html(c.id)}" ${c.id === dest ? "selected" : ""}>${html(c.name)}${c.isDefault ? " (primary)" : ""}</option>`).join("")}<option value="new" ${dest === "new" ? "selected" : ""}>Create a separate calendar…</option></select></label>
 ${dest === "new" ? input("newCalendar", "New calendar name", newCalendar, "text", 100) : ""}
 <p class="small account">${html(account)} · ${html(data.zone)}</p>`
     : btn("connect", "Connect to Outlook", "refresh-cw")
 }
 </section>${errorBox()}<div class="foot">${btn("save", "Add to Outlook", "calendar-check", "main")}<p class="small">No invitations or reminders. Check the calendar’s sharing settings before saving.</p></div>`;
}
function summary(e: Draft) {
  const last = e.allDay ? shift(e.end, -1) : e.end;
  let line = nice(e.start);
  if (!e.allDay) line += " · " + e.start.slice(11);
  if (e.allDay ? e.start !== last : e.end !== e.start)
    line +=
      " to " +
      (last.slice(0, 10) === e.start.slice(0, 10) ? "" : nice(last) + " ") +
      (e.allDay ? "" : last.slice(11));
  return html(line);
}
function card(e: Pick | Saved, i: number) {
  const editing = "selected" in e;
  const open = i === expanded;
  const checked = editing ? e.selected : included.has(e.uid);
  const end = e.allDay ? shift(e.end, -1) : e.end;
  const type = e.allDay ? "date" : "datetime-local";
  return `<article class="event ${checked ? "" : "off"}" data-row="${i}">
 <div class="row"><input type="checkbox" data-key="selected" aria-label="Include ${html(e.title)}" ${checked ? "checked" : ""}>
 <button class="head" data-act="toggle" aria-expanded="${open}">
 <span class="date"><small>${nice(e.start, { month: "short" })}</small>${e.start.slice(8, 10)}</span>
 <span class="caption"><strong>${html(e.title) || "Untitled event"}</strong><span class="small">${summary(e)}</span>
 ${e.tentative ? '<span class="tag">Provisional</span>' : ""}${e.busy ? '<span class="tag busy">Busy</span>' : ""}</span>
 ${icon(open ? "chevron-down" : "chevron-right")}</button></div>
 ${
   open
     ? `<div class="edit form">
 ${
   editing
     ? `${e.evidence ? `<blockquote><b>From the email</b>${html(e.evidence)}</blockquote>` : ""}
 ${input("title", "Event title", e.title)}
 ${option("allDay", "All day", e.allDay)}
 <div class="pair">${input("start", "Starts", e.start, type)}${input("end", e.allDay ? "Last day" : "Ends", end, type)}</div>
 ${!e.allDay ? '<p class="small">Use the same start and end time for a deadline.</p>' : ""}
 ${input("location", "Location", e.location)}
 <label>Event notes<textarea rows="3" maxlength="4000" data-key="notes">${html(e.notes)}</textarea></label>
 <div class="opts">${option("tentative", "Provisional", e.tentative)}${option("busy", "Show as busy", e.busy)}</div>
 ${btn("done", "Done", "check", "sub")}`
     : `<p>${html(e.location || "No location")}</p><p class="notes">${html(e.notes || "No notes")}</p>`
 }
 </div>`
     : ""
 }</article>`;
}
function historyView() {
  return `<h1>Saved groups</h1><p>Choose a group to read its latest events from Outlook.</p>${errorBox()}
 <section class="events">${data.groups.map((g) => `<button class="group" data-act="read" data-id="${g.id}">${icon("calendar-days")}<span><strong>${html(g.label)}</strong><span class="small">${html(g.calendarName)} · ${nice(g.date)}</span></span>${icon("chevron-right")}</button>`).join("") || `<div class="empty">${icon("calendar-plus")}<h2>No saved groups yet</h2><p>Save events from an email to see them here.</p>${btn("home", "Start with an email", "mail")}</div>`}</section>`;
}
function exportView() {
  return `${btn("history", "Saved groups", "arrow-left", "link back")}${message ? `<div class="notice" role="status">${icon("check")} ${html(message)}</div>` : ""}
 <h1>${html(saved.group.label)}</h1><p>${html(saved.group.calendarName)} · ${html(data.zone)}</p>
 <p>Make changes in Outlook, then refresh here to review the version you’ll share.</p>
 <div class="bar"><h2 id="count">${included.size} of ${saved.events.length} selected</h2>${btn("reload", "Refresh", "refresh-cw", "link")}</div>
 <section class="events">${saved.events.map((s, i) => card(s, i)).join("") || "<p>No eligible appointments remain in this calendar.</p>"}</section>
 <section class="panel form"><h2>${icon("file-down")} Share a copy</h2>
 ${option("includeLocations", "Include locations", includeLocations)}${option("includeNotes", "Include event notes", includeNotes)}
 <p class="small">Check the group name, titles and locations for names or private details. Recipients and attachments are excluded.</p>
 </section>${errorBox()}<div class="foot">${btn("download", "Download ICS", "download", "main")}<p class="small">The file captures the events at export time. Export again after further edits.</p></div>`;
}
function draw() {
  const busy = working
    ? `<section class="empty panel wait" role="status">${icon("loader-circle")}<h2>${html(working)}</h2>${abort ? `<p>${html(data.modelName ?? "The local model")} is reading this email on your CPU. Longer messages may take a few minutes.</p>${btn("cancel", "Cancel", "x")}` : ""}</section>`
    : "";
  app.innerHTML = `<header><div class="brand"><img src="/icons/icon-64.png" width="34" height="34" alt="">MailDates</div><span class="local">${icon("cpu")} On device</span></header>
 <nav aria-label="MailDates"><button class="${view === "home" || view === "review" ? "current" : ""}" data-act="home">${icon("mail")} Email</button><button data-act="history" class="${view === "history" || view === "export" ? "current" : ""}">${icon("history")} Saved groups</button></nav>
 ${busy || (view === "home" ? mailPane() : view === "review" ? review() : view === "history" ? historyView() : exportView())}`;
  createIcons({
    icons: {
      Mail,
      Clock,
      CalendarDays,
      ArrowRight,
      ArrowLeft,
      Check,
      CalendarCheck,
      Plus,
      RefreshCw,
      Download,
      ShieldCheck,
      ChevronDown,
      History,
      CalendarPlus,
      LoaderCircle,
      Inbox,
      FileDown,
      Cpu,
      X,
      Monitor,
      LockKeyhole,
      ChevronRight,
    },
  });
  if (error && $("#error")) {
    $("#error").hidden = false;
    $("#error").textContent = error;
  }
  app
    .querySelectorAll<HTMLButtonElement>("nav button")
    .forEach((b) => (b.disabled = !!working));
  updateActions();
}
function updateActions() {
  const main = $<HTMLButtonElement>("button.main");
  if (main)
    main.disabled =
      view === "home"
        ? !mail.body.trim() || !mail.received || !data.installed
        : view === "review"
          ? !draft.some((d) => d.selected) ||
            draft.some(
              (d) =>
                d.selected &&
                (!d.title.trim() ||
                  d.end < d.start ||
                  (d.allDay && d.end === d.start)),
            ) ||
            !!app.querySelector(".event:not(.off) input:invalid") ||
            !label.trim() ||
            !dest ||
            (dest === "new" && !newCalendar.trim())
          : !included.size;
}

async function waitForOutlook() {
  if (typeof Office === "undefined" || typeof Office.onReady !== "function")
    throw Error(
      "Office.js could not load. Reopen MailDates in Outlook or paste the email below.",
    );
  let timer: number | undefined;
  try {
    const host = await Promise.race([
      Office.onReady(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () =>
            reject(
              Error(
                "Outlook is still loading. Choose Reload email to retry or paste the email below.",
              ),
            ),
          6000,
        );
      }),
    ]);
    if (host?.host !== Office.HostType.Outlook)
      throw Error("Open MailDates from a received email in Outlook.");
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadMail() {
  if (!pane) {
    mail = await call({ action: "message" });
    return;
  }
  // A late Office.js response must not overwrite text entered after a timeout.
  // Each explicit reload checks readiness again and reads the current item.
  await waitForOutlook();
  const item = Office.context.mailbox.item as Office.MessageRead | null;
  if (!item?.body)
    throw Error(
      "Select a received email in Outlook, then choose Reload email.",
    );
  const body = await new Promise<string>((resolve, reject) =>
    item.body.getAsync(Office.CoercionType.Text, (r) =>
      r.status === Office.AsyncResultStatus.Succeeded
        ? resolve(r.value)
        : reject(Error("Outlook could not open this message.")),
    ),
  );
  mail = {
    body,
    subject: item.subject,
    received: day(item.dateTimeCreated),
    messageId: item.internetMessageId || item.itemId,
    account: Office.context.mailbox.userProfile.emailAddress,
  };
}
async function connect() {
  const result = await call<{ account: string; calendars: Cal[] }>({
    action: "calendars",
    account: mail.account || undefined,
  });
  account = result.account;
  calendars = result.calendars;
  const prior = data.groups.find((g) => g.source === source);
  dest =
    calendars.find((c) => c.id === prior?.calendarId)?.id ||
    calendars.find((c) => c.isDefault)?.id ||
    "";
}
async function find() {
  const result = await call<{
    source: string;
    events: (Draft & { evidence?: string })[];
    warnings: string[];
  }>(
    {
      action: "extract",
      subject: mail.subject,
      received: mail.received,
      body: mail.body,
      messageId: mail.messageId,
    },
    abort?.signal,
  );
  source = result.source;
  const prior = data.groups.find((g) => g.source === source);
  label =
    prior?.label ||
    mail.subject.trim().slice(0, 220) ||
    "Email dates " + mail.received;
  newCalendar = label.replace(/[\\/:*?"<>|]/g, " ").slice(0, 100);
  warnings = result.warnings;
  if (prior)
    warnings.unshift(
      "You saved dates from this message before. Check the saved group to avoid duplicates.",
    );
  draft = result.events.map((e) => ({ ...e, selected: true }));
  expanded = -1;
  view = "review";
  calendars = [];
  dest = "";
  await connect();
}
function displaySaved(group: Result) {
  saved = group;
  view = "export";
  included = new Set(saved.events.map((e) => e.uid));
  expanded = -1;
  includeNotes = false;
  includeLocations = true;
  data.groups = [
    saved.group,
    ...data.groups.filter((g) => g.id !== saved.group.id),
  ];
}
async function save() {
  const events = draft
    .filter((e) => e.selected)
    .map(({ selected, evidence, ...e }) => e);
  displaySaved(
    await call({
      action: "save",
      account,
      source,
      label,
      events,
      ...(dest === "new" ? { newCalendar } : { calendarId: dest }),
    }),
  );
  const skipped = saved.skipped || 0;
  message =
    String(events.length - skipped) +
    " added to Outlook." +
    (skipped ? " " + skipped + " duplicates skipped." : "");
}
async function readGroup(id: string, refresh = false) {
  const result = await call<Result>({ action: "read", id });
  const keep = included;
  const previous = { includeNotes, includeLocations };
  displaySaved(result);
  if (refresh) {
    includeNotes = previous.includeNotes;
    includeLocations = previous.includeLocations;
    included = new Set(
      result.events.filter((e) => keep.has(e.uid)).map((e) => e.uid),
    );
    message = "Refreshed from Outlook.";
  }
}
async function download() {
  const { ics } = await call<{ ics: string }>({
    action: "export",
    id: saved.group.id,
    version: saved.version,
    selected: [...included],
    includeNotes,
    includeLocations,
  });
  const a = document.createElement("a");
  a.download =
    (saved.group.label
      .replace(/[\\/:*?"<>|\x00-\x1F]/g, " ")
      .trim()
      .slice(0, 100) || "MailDates") + ".ics";
  a.href = URL.createObjectURL(
    new Blob([ics], { type: "text/calendar;charset=utf-8" }),
  );
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  message = pane
    ? "ICS prepared. If Outlook blocks the download, open Saved groups in the local browser window."
    : "ICS prepared. Check your downloads. No invitations were sent.";
}
app.addEventListener("click", async (event) => {
  const b = (event.target as Element).closest<HTMLButtonElement>("[data-act]");
  if (!b || b.disabled) return;
  const action = b.dataset.act;
  if (working && action !== "cancel") return;
  const invalid = app.querySelector<HTMLInputElement>(
    ".event:not(.off) input:invalid",
  );
  if (invalid && ["done", "save", "toggle", "add"].includes(action || "")) {
    invalid.reportValidity();
    return;
  }
  error = "";
  message = "";
  switch (action) {
    case "cancel":
      abort?.abort();
      return;
    case "clear":
      mail = emptyMail();
      break;
    case "load":
      return job("Opening email…", loadMail);
    case "extract":
      return job("Finding dates…", find, true);
    case "connect":
      return job("Connecting to Outlook…", connect);
    case "save":
      return job("Saving to Outlook…", save);
    case "download":
      return job("Checking the latest events…", download);
    case "reload":
      return job("Refreshing from Outlook…", () =>
        readGroup(saved.group.id, true),
      );
    case "read":
      return job("Reading Outlook events…", () => readGroup(b.dataset.id!));
    case "home":
      view = "home";
      break;
    case "history":
      return job("Opening saved groups…", async () => {
        data = await call({ action: "status" });
        view = "history";
      });
    case "toggle": {
      const i = Number(b.closest<HTMLElement>("[data-row]")!.dataset.row);
      expanded = expanded === i ? -1 : i;
      break;
    }
    case "done":
      expanded = -1;
      break;
    case "add": {
      const start = draft.at(-1)?.start.slice(0, 10) || mail.received;
      expanded = draft.length;
      draft.push({
        title: "",
        start,
        end: shift(start, 1),
        busy: false,
        allDay: true,
        location: "",
        notes: "",
        selected: true,
        tentative: false,
      });
      break;
    }
  }
  draw();
  if (action === "add" || (action === "toggle" && expanded >= 0)) {
    const row = $<HTMLElement>('[data-row="' + expanded + '"]');
    row?.scrollIntoView({ block: "nearest" });
    if (action === "add")
      row.querySelector<HTMLInputElement>("input[data-key=title]")?.focus();
  } else if (action === "home") window.scrollTo(0, 0);
});
app.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  const key = el.dataset.key;
  if (!key) return;
  const row = el.closest<HTMLElement>("[data-row]");
  if (row) {
    const index = Number(row.dataset.row);
    if (view === "export") {
      const id = saved.events[index].uid;
      if (el.checked) included.add(id);
      else included.delete(id);
      row.classList.toggle("off", !el.checked);
      $("#count").textContent =
        included.size + " of " + saved.events.length + " selected";
    } else {
      const e = draft[index];
      switch (key) {
        case "selected":
          e.selected = el.checked;
          row.classList.toggle("off", !e.selected);
          $("#count").textContent =
            draft.filter((x) => x.selected).length +
            " of " +
            draft.length +
            " selected";
          break;
        case "tentative":
          if (!el.checked) {
            e.title = e.title.replace(/ \(provisional\)$/i, "");
            row.querySelector<HTMLInputElement>("[data-key=title]")!.value =
              e.title;
          }
          e.tentative = el.checked;
          break;
        case "busy":
          e[key] = el.checked;
          break;
        case "notes":
        case "title":
        case "location":
          e[key] = el.value;
          break;
        case "allDay": {
          if (el.checked) {
            e.start = e.start.slice(0, 10);
            e.end = shift(e.end, 1);
            e.busy = false;
          } else {
            e.start = e.start + "T09:00";
            e.end = shift(e.end, -1) + "T09:00";
          }
          e.allDay = el.checked;
          draw();
          return;
        }
        case "end":
        case "start": {
          if (!el.value || !el.validity.valid) {
            updateActions();
            return;
          }
          if (key === "end") e.end = e.allDay ? shift(el.value, 1) : el.value;
          else {
            const instant = e.allDay
              ? e.end === shift(e.start, 1)
              : e.start === e.end;
            e.start = el.value;
            if (instant || e.end < e.start || (e.allDay && e.end === e.start)) {
              e.end = e.allDay ? shift(e.start, 1) : e.start;
              row.querySelector<HTMLInputElement>("[data-key=end]")!.value =
                e.allDay ? shift(e.end, -1) : e.end;
            }
          }
          break;
        }
      }
    }
  } else
    switch (key) {
      case "body":
      case "received":
      case "subject":
        mail.messageId = "";
        mail[key] = el.value;
        break;
      case "label":
        label = el.value;
        break;
      case "dest":
        dest = el.value;
        draw();
        return;
      case "newCalendar":
        newCalendar = el.value;
        break;
      case "includeNotes":
        includeNotes = el.checked;
        break;
      case "includeLocations":
        includeLocations = el.checked;
        break;
    }
  updateActions();
});
async function start() {
  await job("Opening MailDates…", async () => {
    data = await call({ action: "status" });
    if (!data.installed)
      throw Error("Run Start MailDates to install the local model.");
    if (pane) await loadMail();
  });
}
void start();
