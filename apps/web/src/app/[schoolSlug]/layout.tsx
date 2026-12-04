import type { Metadata } from 'next';
import { LangProvider } from '@/lib/tenant/i18n';

export const metadata: Metadata = {
  title: 'Institution Portal | Bpori (বই পড়ি)',
  description:
    'Multi-tenant Academic, Attendance, Admit Card & Finance Management Portal powered by Bpori.',
};

export default function TenantLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <LangProvider>{children}</LangProvider>;
}
