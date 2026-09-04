/**
 * Phase 2 — Google Calendar sync (not yet active).
 *
 * Requires a Google Cloud OAuth client (Calendar API scope) connected to the
 * team's Gmail account. Once available, set these as Worker secrets:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN
 *
 * Wire-up plan: call `syncEventToCalendar` from the events route after
 * create/update, and delete the linked calendar event on event delete.
 */

export type CalendarEventInput = {
  id: number;
  name: string;
  date: string;
  time: string;
  durationMinutes: number;
  notes?: string | null;
};

export async function syncEventToCalendar(_event: CalendarEventInput): Promise<{ calendarEventId: string } | null> {
  // Not implemented yet — needs Google OAuth credentials.
  return null;
}
