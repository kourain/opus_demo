import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Opus Demo',
  description: 'Demo phát audio stream Opus với Next.js',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body>
        {children}
      </body>
      <script src="opus-decoder.min.js"></script>
    </html>
  );
}
