import type { ReactNode } from 'react';
import { privateSegmentMetadata } from '@/lib/seo/metadata';

// Private page: title and noindex in the initial HTML (the page is a client component).
export const generateMetadata = privateSegmentMetadata('login');

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
