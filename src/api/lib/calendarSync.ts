import { eq } from "drizzle-orm";
import { events } from "../../db/schema";
import type { Db } from "../../db";
import {
  createCalendarEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
  computeEventTimes,
  computeTravelTimes,
} from "../integrations/calendar";

type GoogleCreds = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
};

export type SyncableEvent = {
  id: number;
  name: string;
  date: string;
  time: string;
  durationMinutes: number;
  transportMinutes: number;
  venue: string | null;
  notes: string | null;
  calendarEventId: string | null;
  calendarTravelEventId: string | null;
};

const RELEVANT_FIELDS = ["name", "date", "time", "durationMinutes", "transportMinutes", "venue"] as const;

export function calendarRelevantFieldsChanged(before: SyncableEvent, after: SyncableEvent): boolean {
  return RELEVANT_FIELDS.some((f) => before[f] !== after[f]);
}

function mainEventFields(event: SyncableEvent) {
  return {
    summary: event.name,
    location: event.venue,
    notes: event.notes,
    ...computeEventTimes(event.date, event.time, event.durationMinutes),
  };
}

function travelEventFields(event: SyncableEvent) {
  return {
    summary: `Drive to ${event.name}`,
    location: event.venue,
    ...computeTravelTimes(event.date, event.time, event.transportMinutes),
  };
}

/** Creates calendar events (main + travel if needed) for a brand-new event and persists the ids. */
export async function createEventCalendarLinks(env: GoogleCreds, db: Db, event: SyncableEvent): Promise<void> {
  try {
    const calendarEventId = await createCalendarEvent(env, mainEventFields(event));
    const calendarTravelEventId = event.transportMinutes > 0 ? await createCalendarEvent(env, travelEventFields(event)) : null;
    await db.update(events).set({ calendarEventId, calendarTravelEventId }).where(eq(events.id, event.id));
  } catch (err) {
    console.error("Calendar sync (create) failed:", err);
  }
}

/** Updates (or creates/deletes as needed) the linked calendar events for an edited event — only if a calendar-relevant field actually changed. */
export async function syncEventCalendarLinks(env: GoogleCreds, db: Db, before: SyncableEvent, after: SyncableEvent): Promise<void> {
  if (!calendarRelevantFieldsChanged(before, after)) return;

  try {
    await updateCalendarEvent(env, after.calendarEventId, mainEventFields(after));
  } catch (err) {
    console.error("Calendar sync (update) failed:", err);
  }

  try {
    if (after.transportMinutes > 0) {
      if (after.calendarTravelEventId) {
        await updateCalendarEvent(env, after.calendarTravelEventId, travelEventFields(after));
      } else {
        const calendarTravelEventId = await createCalendarEvent(env, travelEventFields(after));
        await db.update(events).set({ calendarTravelEventId }).where(eq(events.id, after.id));
      }
    } else if (after.calendarTravelEventId) {
      await deleteCalendarEvent(env, after.calendarTravelEventId);
      await db.update(events).set({ calendarTravelEventId: null }).where(eq(events.id, after.id));
    }
  } catch (err) {
    console.error("Calendar sync (travel) failed:", err);
  }
}

/** Deletes both linked calendar events (main + travel), if present. Call once the DB row is gone. */
export async function deleteEventCalendarLinks(
  env: GoogleCreds,
  event: { calendarEventId: string | null; calendarTravelEventId: string | null }
): Promise<void> {
  try {
    await deleteCalendarEvent(env, event.calendarEventId);
  } catch (err) {
    console.error("Calendar sync (delete) failed:", err);
  }
  try {
    await deleteCalendarEvent(env, event.calendarTravelEventId);
  } catch (err) {
    console.error("Calendar sync (delete travel) failed:", err);
  }
}
