import {readLocale} from '@/modules/i18n/server';
import {translate} from '@/modules/i18n/translate';

import {BrandLogo} from '@/components/brand-logo';
import {CustomerPasswordRecovery} from '@/components/customer-password-recovery';
export const metadata={title:'Lupa kata sandi',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default async function ForgotPasswordPage(){const locale=await readLocale();const t=(value:string)=>translate(locale,value);return <main className="customer-recovery-page"><header><a href="/" aria-label={t("ELITE.VTG — Katalog")}><BrandLogo/></a></header><section className="customer-recovery-card"><h1>{t("Lupa kata sandi?")}</h1><p>{t("Gunakan email atau nomor HP yang Anda daftarkan.")}</p><CustomerPasswordRecovery/></section><footer><a href="/">{t("Kembali ke katalog")}</a></footer></main>;}
