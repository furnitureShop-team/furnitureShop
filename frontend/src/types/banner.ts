export interface Banner {
  id: string;
  title: string;
  image: string;
  alt: string | null;
  link: string | null;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
}
