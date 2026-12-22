'use client';
import {useI18n} from '@/components/i18n';
import type {MalaysiaCheckoutStatus} from '@/modules/order/malaysia-checkout-status';

export function MalaysiaCheckoutNotice({status,onRetry}:{status:MalaysiaCheckoutStatus|null;onRetry:(action:NonNullable<MalaysiaCheckoutStatus['retry']>)=>void}){
 const {t}=useI18n();if(!status)return null;
 return <div id="malaysia-checkout-status" className={'notice malaysia-checkout-status'+(status.retry?' warning':'')} role={status.retry?'alert':'status'} aria-live="polite"><p>{t(status.message)}</p>{status.retry&&<button type="button" className="text-button" onClick={()=>onRetry(status.retry!)}>{t(status.retry==='reload'?'Muat ulang checkout':'Coba lagi')}</button>}</div>;
}
