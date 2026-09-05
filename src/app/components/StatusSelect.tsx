import { STATUS_COLORS } from "./StatusBadge";

export default function StatusSelect<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: readonly T[];
  onChange: (status: T) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className={`status-select badge-${STATUS_COLORS[value] ?? "blue"}`}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}
