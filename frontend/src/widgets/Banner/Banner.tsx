"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { Banner as BannerData } from "@/types/banner";
import Countdown from "@/widgets/Banner/Countdown";
import Image from "next/image";

interface BannerProps {
  banners: BannerData[];
}

export default function Banner({ banners }: BannerProps) {
  const t = useTranslations("Banner");
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (banners.length < 2 || paused) return;

    const interval = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % banners.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [banners.length, paused]);

  if (banners.length === 0) return null;

  const goTo = (index: number) => {
    setActiveIndex((index + banners.length) % banners.length);
  };

  return (
    <section
      id="promo"
      aria-label={t("actualPromos")}
      className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="relative overflow-hidden rounded-3xl bg-charcoal shadow-xl">
        <div
          className="flex transition-transform duration-700 ease-in-out"
          style={{ transform: `translateX(-${activeIndex * 100}%)` }}
        >
          {banners.map((banner, index) => {
            const content = (
              <div
                className="relative isolate flex min-h-72 w-full shrink-0 items-center overflow-hidden sm:min-h-96 lg:min-h-112"
              >
                <Image
                  src={banner.image}
                  alt={banner.alt || banner.title}
                  fill
                  sizes="(max-width: 1280px) 100vw, 1280px"
                  priority={index === 0}
                  className="-z-10 object-cover"
                />

                <div className="absolute inset-0 -z-10 bg-linear-to-r from-black/75 via-black/35 to-transparent" />

                <div className="max-w-3xl px-6 py-12 sm:px-12 lg:px-16">
                  <h2 className="text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
                    {banner.title}
                  </h2>

                  <Countdown endsAt={banner.endsAt} />

                  {banner.link && (
                    <span className="mt-6 inline-flex rounded-full bg-brand px-6 py-3 font-semibold text-charcoal transition hover:bg-brand-hover">
                      {t("viewPromo")}
                      <span className="ml-2" aria-hidden="true">
                        →
                      </span>
                    </span>
                  )}
                </div>
              </div>
            );

            return (
              <div key={banner.id} className="w-full shrink-0">
                {banner.link?.startsWith("/") ? (
                  <Link
                    href={banner.link as never}
                    aria-label={banner.title}
                    className="block"
                    draggable={false}
                  >
                    {content}
                  </Link>
                ) : banner.link ? (
                  <a
                    href={banner.link}
                    aria-label={banner.title}
                    className="block"
                  >
                    {content}
                  </a>
                ) : (
                  content
                )}
              </div>
            );
          })}
        </div>

        {banners.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(activeIndex - 1)}
              aria-label={t("prevBanner")}
              className="absolute left-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-2xl text-white transition hover:bg-black/75 sm:left-5 sm:size-12"
            >
              ‹
            </button>

            <button
              type="button"
              onClick={() => goTo(activeIndex + 1)}
              aria-label={t("nextBanner")}
              className="absolute right-3 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-2xl text-white transition hover:bg-black/75 sm:right-5 sm:size-12"
            >
              ›
            </button>

            <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => goTo(index)}
                  aria-label={t("goToBanner", { n: index + 1 })}
                  aria-current={index === activeIndex ? "true" : undefined}
                  className={`h-2.5 rounded-full transition-all ${
                    index === activeIndex
                      ? "w-8 bg-brand"
                      : "w-2.5 bg-white/70 hover:bg-white"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}