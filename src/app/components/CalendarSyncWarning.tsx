import { useState } from "react";
import { api, ApiError } from "../lib/api";

/** Shown on an event whose Google Calendar sync failed; clicking retries the sync. */
export default function CalendarSyncWarning({
  eventId,
  error,
  onChange,
}: {
  eventId: number;
  error: string;
  onChange: (calendarSyncError: string | null) => void;
}) {
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      const res = await api.post<{ calendarSyncError: string | null }>(`/events/${eventId}/calendar-sync`, {});
      onChange(res.calendarSyncError);
    } catch (err) {
      onChange(err instanceof ApiError ? err.message : "Retry failed");
    } finally {
      setRetrying(false);
    }
  }

  return (
    <button
      type="button"
      className="badge badge-critical calendar-sync-warning"
      title={`Not synced to Google Calendar:\n${error}\n\nClick to retry.`}
      disabled={retrying}
      onClick={retry}
    >
      {retrying ? "Syncing…" : "⚠ Not in calendar · Retry"}
    </button>
  );
}
