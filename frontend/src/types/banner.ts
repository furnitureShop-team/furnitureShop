// Public banner: texts are already in the requested language (the API falls
// back to Russian when a translation is missing).
export interface Banner {
  id: string;
  placement: 'SLIDER' | 'HERO';
  title: string;
  subtitle: string | null;
  buttonText: string | null;
  image: string;
  alt: string | null;
  link: string | null;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
}
