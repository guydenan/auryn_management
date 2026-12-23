import { forwardRef, useEffect, useState } from "react";

type Period = "AM" | "PM";

type Props = {
  /** 24-hour "HH:MM", or "" when not set yet. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
};

const HOURS = ["12", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"];
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

function parse(value: string): { hour: string; minute: string; period: Period } | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  const h24 = Number(match[1]);
  return { hour: String(h24 % 12 === 0 ? 12 : h24 % 12), minute: match[2], period: h24 >= 12 ? "PM" : "AM" };
}

function toValue(hour: string, minute: string, period: Period): string {
  const h24 = (Number(hour) % 12) + (period === "PM" ? 12 : 0);
  return `${String(h24).padStart(2, "0")}:${minute || "00"}`;
}

/**
 * Time picker with hour / minute / AM-PM dropdowns. Unlike the browser's native time
 * input (which starts on AM), a new time starts on PM, since most events are in the evening.
 */
const TimeInput = forwardRef<HTMLSelectElement, Props>(function TimeInput({ value, onChange, onBlur }, ref) {
  const parsed = parse(value);
  const [period, setPeriod] = useState<Period>(parsed?.period ?? "PM");

  useEffect(() => {
    if (parsed) setPeriod(parsed.period);
  }, [value]);

  const hour = parsed?.hour ?? "";
  const minute = parsed?.minute ?? "";
  const minuteOptions = minute && !MINUTES.includes(minute) ? [...MINUTES, minute].sort() : MINUTES;

  return (
    <div className="time-input" onBlur={onBlur}>
      <select ref={ref} aria-label="Hour" value={hour} onChange={(e) => onChange(e.target.value ? toValue(e.target.value, minute, period) : "")}>
        <option value="" disabled>
          --
        </option>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span>:</span>
      <select aria-label="Minute" value={minute} disabled={!hour} onChange={(e) => onChange(toValue(hour, e.target.value, period))}>
        {!hour && <option value="">--</option>}
        {minuteOptions.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
      <select
        aria-label="AM or PM"
        value={period}
        onChange={(e) => {
          const next = e.target.value as Period;
          setPeriod(next);
          if (hour) onChange(toValue(hour, minute, next));
        }}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
});

export default TimeInput;
