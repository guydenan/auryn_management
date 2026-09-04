/**
 * Google Calendar sync.
 *
 * Events that already existed when this was built (linked from the legacy
 * system via calendar_event_id, see migrations/) already had a real Google
 * Calendar entry — those only ever needed update/delete sync, never create.
 * Events created going forward get a real calendar event created for them
 * here, and are then kept in sync the same way as the legacy ones.
 *
 * Every event with transportMinutes > 0 also gets a second "travel" calendar
 * event (driving to the venue), ending exactly when the real event starts.
 * Orchestration (deciding when to create/update/delete which calendar
 * events, and persisting the returned ids) lives in ../lib/calendarSync.ts;
 * this file is just the Google API client.
 */

const CALENDAR_TIMEZONE = "Asia/Jerusalem";

type GoogleCreds = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
};

export async function getAccessToken(env: GoogleCreds): Promise<string> {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error("Google Calendar credentials are not configured");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google token refresh failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google token refresh returned no access_token");
  return data.access_token;
}

export async function testConnection(env: GoogleCreds): Promise<{ summary: string; timeZone: string }> {
  const accessToken = await getAccessToken(env);

  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Calendar API call failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { summary?: string; timeZone?: string };
  return { summary: data.summary ?? "(no name)", timeZone: data.timeZone ?? "unknown" };
}

function toRfc3339Local(date: string, time: string): string {
  return `${date}T${time}:00`;
}

function addMinutesRfc3339(date: string, time: string, minutes: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const base = Date.UTC(y, m - 1, d, h, min);
  const end = new Date(base + minutes * 60000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}T${pad(end.getUTCHours())}:${pad(end.getUTCMinutes())}:00`;
}

/** Start/end for the real event. */
export function computeEventTimes(date: string, time: string, durationMinutes: number): { start: string; end: string } {
  return { start: toRfc3339Local(date, time), end: addMinutesRfc3339(date, time, durationMinutes) };
}

/** Start/end for the "drive to venue" event: starts transportMinutes before the real event, ends exactly when it starts. */
export function computeTravelTimes(date: string, time: string, transportMinutes: number): { start: string; end: string } {
  return { start: addMinutesRfc3339(date, time, -transportMinutes), end: toRfc3339Local(date, time) };
}

export type CalendarEventFields = {
  summary: string;
  location?: string | null;
  notes?: string | null;
  start: string;
  end: string;
};

function eventBody(fields: CalendarEventFields) {
  return {
    summary: fields.summary,
    location: fields.location || undefined,
    description: fields.notes || undefined,
    start: { dateTime: fields.start, timeZone: CALENDAR_TIMEZONE },
    end: { dateTime: fields.end, timeZone: CALENDAR_TIMEZONE },
  };
}

/** Creates a new calendar event and returns its id. */
export async function createCalendarEvent(env: GoogleCreds, fields: CalendarEventFields): Promise<string> {
  const accessToken = await getAccessToken(env);
  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(eventBody(fields)),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Calendar event create failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error("Calendar event create returned no id");
  return data.id;
}

/** Updates an existing linked calendar event. Does nothing if calendarEventId is null. */
export async function updateCalendarEvent(
  env: GoogleCreds,
  calendarEventId: string | null,
  fields: CalendarEventFields
): Promise<void> {
  if (!calendarEventId) return;

  const accessToken = await getAccessToken(env);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(calendarEventId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(eventBody(fields)),
    }
  );

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Calendar event update failed (${res.status}): ${body.slice(0, 200)}`);
  }
}

/** Deletes a linked calendar event. Does nothing if calendarEventId is null. Treats already-gone as success. */
export async function deleteCalendarEvent(env: GoogleCreds, calendarEventId: string | null): Promise<void> {
  if (!calendarEventId) return;

  const accessToken = await getAccessToken(env);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(calendarEventId)}`,
    { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!res.ok && res.status !== 410 && res.status !== 404) {
    const body = await res.text().catch(() => "");
    throw new Error(`Calendar event delete failed (${res.status}): ${body.slice(0, 200)}`);
  }
}
