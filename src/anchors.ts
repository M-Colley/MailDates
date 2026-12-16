import { Temporal } from "@js-temporal/polyfill";
import { GB, casual } from "chrono-node/en";
import type { ParsedComponents as Parts, ParsedResult } from "chrono-node";

export type Anchor = {
  start: string;
  end: string;
  quote: string;
  section: string;
  location: string;
  tentative: boolean;
  month: boolean;
  obsolete: boolean;
};

const uncertain =
  /\b(?:usual|typical|tentative|provisional|expected|proposed|suggested|estimated|tbc|tbd|subject to)\b/i;
const moved =
  /\b(?:moved|postponed|changed|rescheduled|extended|shifted|revised)\b/i;
type Hit = Pick<ParsedResult, "start" | "end" | "text" | "index">;
const pad = (n: number) => String(n).padStart(2, "0");

function dateOf(p: Parts, year?: number) {
  return Temporal.PlainDate.from(
    {
      year: p.isCertain("year") ? p.get("year")! : (year ?? p.get("year")!),
      month: p.get("month")!,
      day: p.isCertain("day") || !p.isCertain("month") ? p.get("day")! : 1,
    },
    { overflow: "reject" },
  );
}

function clock(p?: Parts) {
  return p?.isCertain("hour")
    ? "T" + pad(p.get("hour")!) + ":" + pad(p.get("minute") ?? 0)
    : "";
}

function excerpt(line: string, hit: Hit) {
  const before = line
    .slice(0, hit.index)
    .split(/[.!?;]\s+|\s+so that\s+/i)
    .at(-1)!;
  const after = line
    .slice(hit.index + hit.text.length)
    .split(/(?<=[.!?;])\s+|\s+so that\s+/i)[0];
  const prefix =
    before.length > 110 ? before.slice(-110).replace(/^\S*\s+/, "") : before;
  const source = (
    prefix +
    line.slice(hit.index, hit.index + hit.text.length) +
    after
  ).trim();
  return source.length > 175
    ? source.slice(0, 175).replace(/\s+\S*$/, "")
    : source;
}

function candidates(line: string, ref: Date): Hit[] {
  // Keep offsets unchanged so the quote always comes from the original message.
  let clean = line
    .replace(/[*_#\u00a0]/g, " ")
    .replace(/,(\s*)12(?=\s+noon\b)/gi, "$1at ")
    // Prevent "14 June, first thing" from being parsed as "June first".
    .replace(/\bfirst\s+thing\b/gi, (s) => "promptly".padEnd(s.length))
    // Chrono distinguishes the month from the modal verb only after "in".
    .replace(/\b(?:early|mid|late|by|during)(?:\s+|-)(?=May\b)/gi, (s) =>
      "in ".padStart(s.length),
    )
    .replace(/\bfrom(?=\s+\d{1,2}\s+[a-z]{3,9}\b)/gi, ";   ")
    .replace(
      /\bbetween\s+\d{1,2}\s+[a-z]+\s+and(?=\s+\d{1,2}\s+[a-z]+)/gi,
      (s) => s.slice(0, -3) + "to ",
    );
  // A rescheduling message usually describes two distinct dates.
  if (moved.test(line) && /\bfrom\b/i.test(line)) {
    clean = clean.replace(/\bto(?=\s+(?:\w+[, ]+\s*)?\d{1,2}\b)/gi, "; ");
  }
  const hits = GB.parse(clean, ref, { forwardDate: true });
  return hits.map((hit) => {
    // The UK parser reads a month followed by two digits as a two-digit year.
    if (!hit.start.isCertain("day") && /\b[a-z]+\s+\d\d\b/i.test(hit.text)) {
      const alt = casual.parse(hit.text, ref, { forwardDate: true })[0];
      if (alt?.start.isCertain("day") && alt.start.isCertain("month"))
        return { ...hit, start: alt.start, end: alt.end };
    }
    return hit;
  });
}

function isDate({ start, text }: Hit) {
  if (
    /^(?:now|(?:in\s+)?(?:the|a|an|last|next|this)?\s*(?:day|week|month|year)s?)$/i.test(
      text,
    )
  )
    return false;
  return (
    start.isCertain("month") ||
    start.isCertain("weekday") ||
    /\b(?:tomorrow|today)\b/i.test(text)
  );
}

function superseded(line: string, hits: Hit[], index: number) {
  const hit = hits[index];
  const previous = hits[index - 1];
  const before = line
    .slice(previous ? previous.index + previous.text.length : 0, hit.index)
    .split(/[.!?;]\s+/)
    .at(-1)!;
  const after = line.slice(hit.index + hit.text.length, hits[index + 1]?.index);
  return (
    /\b(?:(?:previous|earlier|old|original)\s+(?:deadline|date|email|message|schedule)|originally|superseded|obsolete|instead of|no longer|cancelled)\b/i.test(
      before,
    ) ||
    (moved.test(line) && /\bfrom\s*$/i.test(before)) ||
    /^\s*(?:(?:is|was|has been|now)\s+)*(?:superseded|cancelled|obsolete|moved|rescheduled|changed|postponed)\b/i.test(
      after,
    )
  );
}

// Prefer a dated schedule row over a matching reminder in the introduction.
// Keep different tasks on the same date, including rows in separate sections.
function deduplicate(rows: Anchor[]) {
  const label =
    /^[\s•*\-]*(?:(?:until|from|by)\s+)?\d{1,2}\s+[a-z]{3,9}[*\s]*:/i;
  const words = (s: string) =>
    new Set(
      (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 5)),
    );
  const labelled = rows.filter((r) => label.test(r.quote));
  return rows.filter((r) => {
    if (label.test(r.quote)) return true;
    const terms = words(r.quote);
    return !labelled.some(
      (l) =>
        l.start === r.start &&
        l.end === r.end &&
        [...words(l.quote)].filter((w) => terms.has(w)).length >= 3,
    );
  });
}

export function anchors(
  body: string,
  received: string,
  subject: string,
): Anchor[] {
  const ref = new Date(received.slice(0, 10) + "T00:00:00");
  if (!Number.isFinite(ref.getTime()))
    throw new Error("Check the message date.");
  const lines = body
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const year =
    Number(
      subject.match(/\b20\d\d\b/)?.[0] ??
        body.match(
          /\b(?:for|in|during|year|programme|session|admissions|schedule|calendar|timeline)\s+(20\d\d)\b/i,
        )?.[1] ??
        body.match(
          /\b(20\d\d)\s+(?:schedule|programme|timeline|admissions|calendar)\b/i,
        )?.[1],
    ) || undefined;
  const out = new Map<string, Anchor>();
  let section = subject;
  let provisional = false;
  for (const [i, line] of lines.entries()) {
    if (
      /^(?:to|cc|bcc|from|subject|sent|reply-to):|^On .+ wrote:$|^Sent on\b/i.test(
        line,
      ) ||
      (/^date:/i.test(line) &&
        /^(?:to|cc|subject|from):/i.test(lines[i + 1] ?? ""))
    )
      continue;
    const hits = candidates(line, ref);
    const dates = hits.filter(isDate);
    if (!dates.length) {
      const heading = line.match(
        /^(?:\d+[.)]\s+|#{1,5}\s+)(.{2,75}[^.!?])$|^(.{2,78}):$/,
      );
      if (heading) {
        section = (heading[1] ?? heading[2]).trim();
        provisional = uncertain.test(section);
      }
      if (
        /\b(?:suggested|proposed|tentative|draft|provisional) (?:process|procedure|schedule|timeline|plan|timetable)\b/i.test(
          line,
        )
      )
        provisional = true;
      continue;
    }
    const following = lines.slice(i + 1, i + 4);
    const stop = following.findIndex(
      (l) => !/^[-*•\s]*(?:time|when|location|venue|where|agenda)\s*:/i.test(l),
    );
    const details = stop < 0 ? following : following.slice(0, stop);
    const timeLine = details.find((l) => /\b(?:time|when)\s*:/i.test(l));
    const location =
      [line, ...details]
        .join("\n")
        .match(/\b(?:location|venue|where)\s*:\s*([^\n;]+)/i)?.[1]
        .trim() ?? "";
    const timing =
      dates.length === 1
        ? timeLine
          ? candidates(timeLine, ref)[0]
          : hits.find(
              (h) =>
                !isDate(h) &&
                clock(h.start) &&
                /:\d\d|[ap]m|noon|midnight/i.test(h.text),
            )
        : undefined;
    for (const [index, hit] of dates.entries()) {
      const quote = excerpt(line, hit);
      const prefix = line.slice(0, hit.index);
      const month = hit.start.isCertain("month") && !hit.start.isCertain("day");
      if (
        month &&
        (/^(?:dear|hello|hi|thanks|regards)[, ]/i.test(line) ||
          (/^[a-z]+[.,]?$/i.test(line) &&
            /(?:regards|wishes|thanks|best|sincerely)[,.!]?$/i.test(
              lines[i - 1] ?? "",
            )))
      )
        continue;
      const week =
        /\b(?:week (?:of|beginning|commencing|starting)|w\/c)\s*$/i.test(
          prefix,
        );
      const timed = clock(hit.start) ? hit : timing;
      const begin = clock(timed?.start);
      const finish = clock(timed?.end);
      let startDate: Temporal.PlainDate;
      let endDate: Temporal.PlainDate;
      try {
        const inferred =
          hit.start.isCertain("month") && !hit.end?.isCertain("year")
            ? year
            : undefined;
        startDate = dateOf(hit.start, inferred);
        endDate = week
          ? startDate.add({ days: 6 })
          : hit.end?.isCertain("day")
            ? dateOf(hit.end, startDate.year)
            : startDate;
        if (
          Temporal.PlainDate.compare(endDate, startDate) < 0 &&
          !hit.end?.isCertain("year")
        )
          endDate = endDate.add({ years: 1 });
        if (finish && finish < begin && endDate.equals(startDate))
          endDate = endDate.add({ days: 1 });
      } catch {
        continue;
      }
      const start = startDate.toString() + begin;
      const end =
        endDate.add({ days: begin ? 0 : 1 }).toString() + (finish || begin);
      const row: Anchor = {
        start,
        end,
        quote,
        section,
        location,
        tentative:
          month ||
          uncertain.test(quote) ||
          (provisional && !/\b(?:deadline|confirmed|fixed)\b/i.test(quote)),
        obsolete: superseded(line, dates, index),
        month,
      };
      out.set(JSON.stringify([start, end, section, quote]), row);
    }
  }
  if (
    !out.size &&
    subject &&
    candidates(subject, ref).some((h) => h.start.isCertain("day"))
  ) {
    return anchors(subject + "\n" + body, received, "");
  }
  return deduplicate([...out.values()]);
}
