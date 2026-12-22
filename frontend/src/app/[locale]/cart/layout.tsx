import type { ReactNode } from 'react';
import { privateSegmentMetadata } from '@/lib/seo/metadata';

// Private page: title and noindex in the initial HTML (the page is a client component).
export const generateMetadata = privateSegmentMetadata('cart');

export default function CartLayout({ children }: { children: ReactNode }) {
  return children;
}
