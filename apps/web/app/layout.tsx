import type { Metadata } from 'next';
import { Kanit } from 'next/font/google';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { FocusFirstError } from '../components/FocusFirstError';
import { parsePreferences } from '../lib/preferences';
import './globals.css';

const font = Kanit({ subsets: ['thai', 'latin'], weight: ['300', '400', '500', '600'], display: 'swap' });

export const metadata: Metadata = { title: 'ระบบแจ้งซ่อม', icons: { icon: '/icon.svg' } };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { theme, font_scale } = parsePreferences(await cookies());
  return (
    <html lang="th" data-theme={theme} data-font-scale={font_scale}>
      <body className={font.className}>
        <FocusFirstError />
        {children}
      </body>
    </html>
  );
}
