/**
 * Phase 2 — Google Calendar sync.
 *
 * Auth foundation (getAccessToken, testConnection) is wired up. Event
 * create/update/delete sync (syncEventToCalendar) is still a stub — next
 * step once the connection test passes.
 *
 * Wire-up plan: call `syncEventToCalendar` from the events route after
 * create/update, and delete the linked calendar event on event delete.
 */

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

export type CalendarEventInput = {
  id: number;
  name: string;
  date: string;
  time: string;
  durationMinutes: number;
  notes?: string | null;
};

export async function syncEventToCalendar(_event: CalendarEventInput): Promise<{ calendarEventId: string } | null> {
  // Not implemented yet — connection works, event create/update/delete sync is next.
  return null;
}
