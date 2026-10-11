"use client";

import { useEffect, useState } from "react";

interface CountdownProps {
  endsAt: string | null;
}

export default function Countdown({ endsAt }: CountdownProps) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt) return;

    const endTime = new Date(endsAt).getTime();

    if (Number.isNaN(endTime)) return;

    const interval = window.setInterval(() => {
      const difference = endTime - Date.now();

      setRemaining(difference > 0 ? difference : 0);

      if (difference <= 0) {
        window.clearInterval(interval);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [endsAt]);

  if (remaining === null || remaining <= 0) {
    return null;
  }

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const format = (value: number) => String(value).padStart(2, "0");

  return (
    <div className="mt-6"  role="timer"
         aria-label={`До окончания акции: ${days} дней, ${hours} часов, ${minutes} минут`}>
      <p className="mb-2 text-sm font-medium text-white/90">
        До окончания акции:
      </p>
      <div className="flex flex-wrap gap-2">
        {[
          { value: days, label: "дней" },
          { value: hours, label: "часов" },
          { value: minutes, label: "минут" },
          { value: seconds, label: "секунд" },
        ].map((item) => (
          <div
            key={item.label}
            className="flex min-w-16 flex-col items-center rounded-xl bg-black/45 px-3 py-2 text-white backdrop-blur-sm"
          >
            <span className="text-2xl font-bold tabular-nums">
              {format(item.value)}
            </span>
            <span className="text-xs text-white/80">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
