import type { Metadata, Viewport } from 'next'
import { Archivo } from 'next/font/google'
import './globals.css'

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo' })

export const metadata: Metadata = { title: 'ConnectHub', description: 'Share photos and stories with friends, message them and call them.', icons: '/icon.svg' }
export const viewport: Viewport = { themeColor: '#141414' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${archivo.variable} antialiased`}><body>{children}</body></html>
}
