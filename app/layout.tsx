import {LanguageProvider} from '@/components/i18n';
import {readLocale} from '@/modules/i18n/server';
import type { Metadata, Viewport } from 'next';
import '@/styles/malaysia-language.css';
import './globals.css'
import './rewards.css';
import './loyalty.css';
import './member-invite.css';
import './checkout-simplification.css';
import './order-progress.css';
import {AnalyticsClient} from '@/components/analytics-client';
export async function generateMetadata():Promise<Metadata> {const locale=await readLocale();return {
  title: { default: 'ELITE.VTG — Shop', template: '%s | ELITE.VTG' },
  description: locale==='en'?'Curated vintage from ELITE.VTG. Choose your pieces, select a size and checkout.':'Koleksi curated vintage ELITE.VTG. Pilih barang, ukuran, dan lanjutkan ke pembayaran.',
  applicationName: 'ELITE.VTG',
  icons: { icon: '/favicon.svg', apple: '/icons/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
};}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#071f3a' };
export default async function RootLayout({ children }: { children: React.ReactNode }) { const locale=await readLocale();return <html lang={locale}><body><LanguageProvider initialLocale={locale}><AnalyticsClient/>{children}</LanguageProvider></body></html>; }
