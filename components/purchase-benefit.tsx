'use client';
import {useI18n} from '@/components/i18n';

import {useEffect,useState} from 'react';
import {readCustomer} from '@/modules/catalog/customer-request';
import {visibleRefresh} from '@/modules/catalog/visible-refresh';
import type {PurchasePromotion} from '@/modules/order/first-purchase';
import type {CustomerProfile} from '@/modules/catalog/customer-types';
export function usePurchaseBenefit() {
 const [promotion,setPromotion]=useState<PurchasePromotion|null>(null),[customer,setCustomer]=useState<CustomerProfile|null>(null),[loading,setLoading]=useState(true),[rewardCount,setRewardCount]=useState(0);
 useEffect(()=>{
  let active=true;
  async function load(){try{const data=await readCustomer();if(active){setPromotion(data.promotion);setCustomer(data.customer);setRewardCount(data.rewardCount??0);}}catch{if(active){setPromotion(null);setRewardCount(0);}}finally{if(active)setLoading(false);}}
  void load();window.addEventListener('elite:customer-change',load);const stop=visibleRefresh(()=>{void load()});
  return()=>{active=false;window.removeEventListener('elite:customer-change',load);stop()};
 },[]);
 return {promotion,customer,loading,rewardCount};
}
export function PurchaseBenefit({promotion,currentOrderId}:{promotion:PurchasePromotion|null;currentOrderId?:string}) {const {t}=useI18n();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function resume(){setBusy(true);setError('');try{const reply=await fetch('/api/order/first-purchase',{method:'POST'});const value=await reply.json();if(!reply.ok)throw Error(value.error||'Invoice belum dapat dibuka.');window.location.assign('/order');}catch(e){setError((e as Error).message);setBusy(false);}}
 if(!promotion||promotion.state!=='reserved'||promotion.orderId===currentOrderId)return null;
 const invoice=encodeURIComponent(promotion.orderId);
 return <div className="purchase-benefit">
  <div><p>{t("Voucher pembelian pertama masih tersimpan di invoice ")}{promotion.orderType==='reserve'?t('Reserve'):t('sebelumnya')}</p>
   <small>{t("Diskon tetap ada di invoice itu dan belum bisa dipakai di checkout baru.")}</small>
   {error&&<small role="alert">{t(error)}</small>}
  </div>
  {promotion.orderType==='reserve'?<a className="text-button" href={'/order?reserveInvoice='+invoice}>{t("Buka Reserve")}</a>:
   promotion.hasProof?<a className="text-button" href={'/lacak?invoice='+invoice}>{t("Lihat status pembayaran")}</a>:
   <button type="button" className="text-button" disabled={busy} onClick={()=>void resume()}>{busy?t('Membuka…'):t('Lanjutkan pesanan diskon')}</button>}
 </div>;
}
