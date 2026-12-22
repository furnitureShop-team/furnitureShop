import type { ReactNode } from 'react';
import { privateSegmentMetadata } from '@/lib/seo/metadata';

// Personal list: title and noindex in the initial HTML (the page is a client component).
export const generateMetadata = privateSegmentMetadata('favorites');

export default function FavoritesLayout({ children }: { children: ReactNode }) {
  return children;
}
