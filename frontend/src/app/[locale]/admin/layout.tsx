import type { ReactNode } from 'react';
import { privateSegmentMetadata } from '@/lib/seo/metadata';
import AdminShell from './AdminShell';

// Every admin page (and the admin login) is noindex; the client shell does
// the access checks and the navigation.
export const generateMetadata = privateSegmentMetadata('admin');

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
