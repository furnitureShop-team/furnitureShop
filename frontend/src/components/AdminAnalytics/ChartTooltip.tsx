'use client';

export interface ChartTooltipRow {
  label: string;
  value: string;
  color: string;
}

/** Tooltip body shared by the analytics charts (Recharts `content`). */
export function ChartTooltipBox({
  title,
  rows,
}: {
  title: string;
  rows: ChartTooltipRow[];
}) {
  return (
    <div className="min-w-40 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 font-medium text-gray-900">{title}</p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span className="text-gray-500">{row.label}</span>
            <span className="ml-auto pl-3 font-semibold text-gray-900 tabular-nums">
              {row.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
