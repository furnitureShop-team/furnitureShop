"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";

export const CountdownTimer = () => {
  const t = useTranslations("Countdown");

  const [timeLeft, setTimeLeft] = useState({
    days: "00",
    hours: "00",
    minutes: "00",
    seconds: "00",
  });

  useEffect(() => {
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + 3);

    const timer = setInterval(() => {
      const now = new Date().getTime();
      const distance = endDate.getTime() - now;

      if (distance < 0) {
        clearInterval(timer);
        return;
      }

      const days = Math.floor(distance / (1000 * 60 * 60 * 24));
      const hours = Math.floor(
        (distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60),
      );
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);

      setTimeLeft({
        days: String(days).padStart(2, "0"),
        hours: String(hours).padStart(2, "0"),
        minutes: String(minutes).padStart(2, "0"),
        seconds: String(seconds).padStart(2, "0"),
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex space-x-4 text-2xl font-bold">
      <div className="text-center">
        <span className="bg-white/10 px-3 py-1 rounded text-brand-light block min-w-[48px]">
          {timeLeft.days}
        </span>
        <span className="block text-xs font-normal mt-1 text-gray-400">
          {t("days")}
        </span>
      </div>
      <div className="text-center">
        <span className="bg-white/10 px-3 py-1 rounded text-brand-light block min-w-[48px]">
          {timeLeft.hours}
        </span>
        <span className="block text-xs font-normal mt-1 text-gray-400">
          {t("hours")}
        </span>
      </div>
      <div className="text-center">
        <span className="bg-white/10 px-3 py-1 rounded text-brand-light block min-w-[48px]">
          {timeLeft.minutes}
        </span>
        <span className="block text-xs font-normal mt-1 text-gray-400">
          {t("minutes")}
        </span>
      </div>
      <div className="text-center">
        <span className="bg-white/10 px-3 py-1 rounded text-brand-light block min-w-[48px]">
          {timeLeft.seconds}
        </span>
        <span className="block text-xs font-normal mt-1 text-gray-400">
          {t("seconds")}
        </span>
      </div>
    </div>
  );
};