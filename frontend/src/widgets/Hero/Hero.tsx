import Image from 'next/image';
import { Link } from '@/i18n/navigation';

export interface HeroContent {
  title: string;
  subtitle: string | null;
  buttonText: string;
  /** Root-relative path or HTTPS URL; null hides the button. */
  link: string | null;
  image: string;
  alt: string;
  unoptimized: boolean;
}

const buttonClass =
  'inline-block transform rounded-full bg-brand px-6 py-3 font-medium text-charcoal shadow-lg transition-all hover:scale-105 hover:bg-brand-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:px-8 sm:py-4';

// Homepage hero. Content comes from the HERO banner configured in the admin
// panel, or from the built-in defaults when there is none.
export default function Hero({ hero }: { hero: HeroContent }) {
  return (
    <section className="relative flex h-[85svh] min-h-[28rem] items-center justify-center overflow-hidden">
      <Image
        src={hero.image}
        alt={hero.alt}
        fill
        priority
        sizes="100vw"
        unoptimized={hero.unoptimized}
        className="object-cover"
      />

      <div className="absolute inset-0 bg-black/50" />

      <div className="relative z-10 mx-auto w-full max-w-4xl px-4 text-center text-white">
        <h1 className="mx-auto mb-5 max-w-4xl text-[clamp(2.5rem,6vw,4.5rem)] font-bold leading-[1.08] tracking-tight [overflow-wrap:anywhere]">
          {hero.title}
        </h1>

        {hero.subtitle && (
          <p className="mx-auto mb-7 max-w-3xl text-base font-light leading-relaxed text-gray-200 sm:text-lg lg:mb-10 lg:text-xl">
            {hero.subtitle}
          </p>
        )}

        {hero.link?.startsWith('/') ? (
          <Link href={hero.link as never} className={buttonClass}>
            {hero.buttonText}
          </Link>
        ) : hero.link ? (
          <a href={hero.link} className={buttonClass}>
            {hero.buttonText}
          </a>
        ) : null}
      </div>
    </section>
  );
}
