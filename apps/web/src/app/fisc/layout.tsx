import type { Metadata } from 'next';
import { LangProvider } from '@/lib/fisc/i18n';

export const metadata: Metadata = {
  title: 'Future International School & College — FISC Portal | Bpori',
  description:
    'Modern mobile-first Academic, Attendance, Admit Card & Finance Management Portal for Future International School & College on Bpori.',
};

export default function FiscLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <LangProvider>{children}</LangProvider>;
}
