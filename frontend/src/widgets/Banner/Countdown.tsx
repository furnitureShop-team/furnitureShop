'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

interface CountdownProps {
  endsAt: string | null;
}

export default function Countdown({ endsAt }: CountdownProps) {
  const endTime = endsAt ? Date.parse(endsAt) : NaN;

  if (Number.isNaN(endTime)) return null;

  return <CountdownTimer key={endsAt} endTime={endTime} />;
}

function CountdownTimer({ endTime }: { endTime: number }) {
  const t = useTranslations('Countdown');
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const calculateDifference = () => {
      const difference = endTime - Date.now();
      setRemaining(difference > 0 ? difference : 0);
      return difference > 0;
    };

    const hasTimeLeft = calculateDifference();
    if (!hasTimeLeft) return;

    const interval = window.setInterval(() => {
      const isStillRunning = calculateDifference();

      if (!isStillRunning) {
        window.clearInterval(interval);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [endTime]);

  if (remaining === null || remaining <= 0) {
    return null;
  }

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const format = (value: number) => String(value).padStart(2, '0');

  return (
    <div
      className="mt-6"
      role="timer"
      aria-label={`${t('days')}: ${days}, ${t('hours')}: ${hours}, ${t('minutes')}: ${minutes}`}
    >
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {[
          { value: days, label: t('days') },
          { value: hours, label: t('hours') },
          { value: minutes, label: t('minutes') },
          { value: seconds, label: t('seconds') },
        ].map((item) => (
          <div
            key={item.label}
            className="flex min-w-0 flex-col items-center rounded-xl bg-black/45 px-2 py-2 text-white backdrop-blur-sm sm:min-w-16 sm:px-3"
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
