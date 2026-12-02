import type { SocialPlatform, StoreSocialLink } from '@/lib/contactsApi';

interface SocialLinksProps {
  links: StoreSocialLink[];
}

function SocialIcon({ platform }: { platform: SocialPlatform }) {
  if (platform === 'INSTAGRAM') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="18"
          height="18"
          rx="5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <circle
          cx="12"
          cy="12"
          r="4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
      </svg>
    );
  }

  if (platform === 'WHATSAPP') {
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path
          d="M20.5 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.7a8.5 8.5 0 1 1 16.3-3.8Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M8.5 8.5c.5 2.8 2.2 4.5 5 5.2l1.2-1.2 2 .9c-.2 1.4-1.5 2.2-2.8 1.9-3.4-.8-5.7-3.1-6.5-6.5-.3-1.3.5-2.6 1.9-2.8l.9 2-1.7.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path
        d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SocialLinks({ links }: SocialLinksProps) {
  if (links.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-3">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={link.platform}
          title={link.platform}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-current transition hover:opacity-70"
        >
          <SocialIcon platform={link.platform} />
        </a>
      ))}
    </div>
  );
}
