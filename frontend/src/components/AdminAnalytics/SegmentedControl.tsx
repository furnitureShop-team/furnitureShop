'use client';

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}

/** Toggle group; stretches to the full width on phones. */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex w-full max-w-full overflow-x-auto rounded-xl border border-gray-200 bg-gray-50 p-1 sm:inline-flex sm:w-auto ${className}`}
    >
      {options.map((option) => {
        const isActive = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.value)}
            className={`min-h-9 flex-1 shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition sm:flex-none ${
              isActive
                ? 'analytics-segment-active shadow-sm'
                : 'text-gray-500 hover:text-gray-900'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
