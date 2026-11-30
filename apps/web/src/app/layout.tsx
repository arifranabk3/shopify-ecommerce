import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Elvora AI Commerce OS',
  description: 'Multi-Tenant, Multi-Store Autonomous Commerce Operating System',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-background text-text antialiased min-h-screen">
        {children}
      </body>
    </html>
  );
}
