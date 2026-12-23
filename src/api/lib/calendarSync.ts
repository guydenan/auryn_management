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
  status?: string;
  name: string;
  date: string;
  time: string;
  durationMinutes: number;
  transportMinutes: number;
  venue: string | null;
  notes: string | null;
  calendarEventId: string | null;
  calendarTravelEventId: string | null;
  calendarSyncError: string | null;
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
    summary: "Leave for event",
    location: event.venue,
    ...computeTravelTimes(event.date, event.time, event.transportMinutes),
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Brings an event's calendar entries (main + travel) in line with the event,
 * persisting any newly created ids as soon as they exist so a later failure
 * can't orphan them. Records the outcome in calendarSyncError (null on
 * success) so failures are visible in the UI and can be retried.
 *
 * createMissingMain: legacy events that never had a calendar entry stay
 * unlinked on ordinary edits; a missing main entry is only created for new
 * events and for events whose earlier sync failed.
 */
async function reconcileCalendarLinks(
  env: GoogleCreds,
  db: Db,
  event: SyncableEvent,
  createMissingMain: boolean
): Promise<string | null> {
  // A canceled event must not stay on the calendar: remove its entries instead of syncing them.
  if (event.status === "Canceled") return removeCanceledEventCalendarLinks(env, db, event);

  const errors: string[] = [];

  try {
    if (event.calendarEventId) {
      await updateCalendarEvent(env, event.calendarEventId, mainEventFields(event));
    } else if (createMissingMain) {
      const calendarEventId = await createCalendarEvent(env, mainEventFields(event));
      await db.update(events).set({ calendarEventId }).where(eq(events.id, event.id));
    }
  } catch (err) {
    console.error("Calendar sync (event) failed:", err);
    errors.push(errorMessage(err));
  }

  try {
    if (event.transportMinutes > 0) {
      if (event.calendarTravelEventId) {
        await updateCalendarEvent(env, event.calendarTravelEventId, travelEventFields(event));
      } else {
        const calendarTravelEventId = await createCalendarEvent(env, travelEventFields(event));
        await db.update(events).set({ calendarTravelEventId }).where(eq(events.id, event.id));
      }
    } else if (event.calendarTravelEventId) {
      await deleteCalendarEvent(env, event.calendarTravelEventId);
      await db.update(events).set({ calendarTravelEventId: null }).where(eq(events.id, event.id));
    }
  } catch (err) {
    console.error("Calendar sync (travel) failed:", err);
    errors.push(errorMessage(err));
  }

  const calendarSyncError = errors.length > 0 ? [...new Set(errors)].join("\n") : null;
  if (calendarSyncError !== event.calendarSyncError) {
    await db.update(events).set({ calendarSyncError }).where(eq(events.id, event.id));
  }
  return calendarSyncError;
}

/** Deletes a canceled event's calendar entries and clears the stored ids. Records a failure so it can be retried. */
async function removeCanceledEventCalendarLinks(env: GoogleCreds, db: Db, event: SyncableEvent): Promise<string | null> {
  const errors: string[] = [];
  const cleared: { calendarEventId?: null; calendarTravelEventId?: null } = {};
  for (const key of ["calendarEventId", "calendarTravelEventId"] as const) {
    if (!event[key]) continue;
    try {
      await deleteCalendarEvent(env, event[key]);
      cleared[key] = null;
    } catch (err) {
      console.error("Calendar sync (remove canceled) failed:", err);
      errors.push(errorMessage(err));
    }
  }
  const calendarSyncError = errors.length > 0 ? [...new Set(errors)].join("\n") : null;
  if (Object.keys(cleared).length > 0 || calendarSyncError !== event.calendarSyncError) {
    await db.update(events).set({ ...cleared, calendarSyncError }).where(eq(events.id, event.id));
  }
  return calendarSyncError;
}

/** Creates calendar events (main + travel if needed) for a brand-new event and persists the ids. */
export async function createEventCalendarLinks(env: GoogleCreds, db: Db, event: SyncableEvent): Promise<void> {
  await reconcileCalendarLinks(env, db, event, true);
}

/**
 * Updates (or creates/deletes as needed) the linked calendar events for an edited event — only if a
 * calendar-relevant field actually changed, or an earlier sync failed and still needs retrying.
 */
export async function syncEventCalendarLinks(env: GoogleCreds, db: Db, before: SyncableEvent, after: SyncableEvent): Promise<void> {
  const pendingFailure = after.calendarSyncError !== null;
  const justCanceled = after.status === "Canceled" && before.status !== "Canceled";
  if (!calendarRelevantFieldsChanged(before, after) && !pendingFailure && !justCanceled) return;
  await reconcileCalendarLinks(env, db, after, pendingFailure);
}

/** Manual retry for an event whose last sync failed. Returns the new error, or null if it's now in sync. */
export async function retryEventCalendarLinks(env: GoogleCreds, db: Db, event: SyncableEvent): Promise<string | null> {
  return reconcileCalendarLinks(env, db, event, true);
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
