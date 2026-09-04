import { STATUSES, type Status } from "../../shared/constants";
import { STATUS_COLORS } from "./StatusBadge";

export default function StatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: Status;
  onChange: (status: Status) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className={`status-select badge-${STATUS_COLORS[value]}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Status)}
      onClick={(e) => e.stopPropagation()}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}
