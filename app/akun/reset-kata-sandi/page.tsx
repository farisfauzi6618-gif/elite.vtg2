import {readLocale} from '@/modules/i18n/server';
import {translate} from '@/modules/i18n/translate';

import {BrandLogo} from '@/components/brand-logo';
import {CustomerPasswordReset} from '@/components/customer-password-reset';
export const metadata={title:'Atur ulang kata sandi',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default async function ResetPasswordPage(){const locale=await readLocale();const t=(value:string)=>translate(locale,value);return <main className="customer-recovery-page"><header><a href="/" aria-label={t("ELITE.VTG — Katalog")}><BrandLogo/></a></header><section className="customer-recovery-card"><CustomerPasswordReset/></section><footer><a href="/">{t("Kembali ke katalog")}</a></footer></main>;}
