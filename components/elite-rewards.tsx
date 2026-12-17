'use client';
import {useI18n} from '@/components/i18n';

import {useEffect,useState} from 'react';
import {visibleRefresh} from '@/modules/catalog/visible-refresh';
import type {RewardQuote} from '@/modules/order/rewards';
import {money} from '@/modules/catalog/catalog-types';
export function useRewardQuote(input:Record<string,unknown>|null,version=''){
 const key=input?JSON.stringify(input):'',enabled=!!input, [quote,setQuote]=useState<RewardQuote|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 const refreshEnabled=!quote||quote.loggedIn||!!quote.campaign;
 useEffect(()=>{if(!enabled)return;const reload=()=>setRevision(v=>v+1);window.addEventListener('elite:customer-change',reload);const stop=refreshEnabled?visibleRefresh(reload,60000):()=>{};return()=>{stop();window.removeEventListener('elite:customer-change',reload)}},[enabled,refreshEnabled]);
 useEffect(()=>{if(!key){setQuote(null);setLoading(false);setError('');return;}const controller=new AbortController();setQuote(null);setLoading(true);setError('');const timer=setTimeout(async()=>{try{const r=await fetch('/api/rewards/quote',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:key,signal:controller.signal});const value=await r.json();if(!r.ok)throw Error(value.error||'Reward belum dapat diperiksa.');if(!controller.signal.aborted)setQuote(value);}catch(e){if(!controller.signal.aborted)setError((e as Error).message);}finally{if(!controller.signal.aborted)setLoading(false);}},150);return()=>{clearTimeout(timer);controller.abort();}},[key,revision,version]);
 const campaignExpiry=quote?.campaign?.endsAt;
 useEffect(()=>{if(!campaignExpiry)return;const delay=campaignExpiry-Date.now();if(delay<=0)return;const timer=setTimeout(()=>{setQuote(null);setRevision(v=>v+1)},Math.min(delay+1,2147483647));return()=>clearTimeout(timer)},[campaignExpiry]);
 return {quote,loading,error,refresh:()=>setRevision(v=>v+1)};
}
export function CatalogRewardNotice({count}:{count:number}){const {t}=useI18n();
 const [dismissed,setDismissed]=useState(false);useEffect(()=>setDismissed(false),[count]);if(!count||dismissed)return null;
 return <aside className="catalog-reward-notice" aria-label={t("ELITE Reward")}><p>{t("Voucher kamu aktif ")}<span>{t("· otomatis digunakan saat checkout")}</span></p><button type="button" aria-label={t("Tutup pemberitahuan voucher")} onClick={()=>setDismissed(true)}>{t("×")}</button></aside>;
}
export function ProductReward({productId,canOrder,version,variantId}:{variantId?:string|null;member?:boolean;productId:string;canOrder:boolean;version:string}){const {t}=useI18n();
 const {quote}=useRewardQuote({context:'product',productId,...(variantId?{variantId}:{})},version);if(!quote||!quote.loggedIn&&!quote.campaign||!quote.options.length&&!quote.campaign)return null;
 if(quote.campaign&&canOrder){
  if(!quote.selected)return null;
  return <div className="personal-reward campaign-product-price"><span>{quote.selected.label}</span>{quote.personalPrice!=null&&<><del>{money(quote.subtotal)}</del><p>{money(quote.personalPrice)}</p></>}</div>;
 }
 return <div className="personal-reward">{canOrder&&quote.personalPrice!=null?<><span>{t("Your ELITE Price")}</span><p>{money(quote.personalPrice)}</p>{quote.selected?.id==='first-purchase-5'&&<small>{t("Untuk 1 barang · diskon maks. Rp50.000 per pesanan")}</small>}</>:<p>{t("ELITE Reward tersedia ")}<small>{t("· diterapkan sesuai syarat saat checkout")}</small></p>}</div>;
}
export function RewardSelection({quote,choice,onChange,loading,error,onRetry}:{quote:RewardQuote|null;choice:string;onChange:(v:string)=>void;loading:boolean;error:string;onRetry:()=>void}){const {t}=useI18n();
 if(error)return <div className="reward-selection reward-error"><p role="status">{t(error)}</p><button type="button" className="text-button" onClick={()=>{onChange('auto');onRetry()}}>{t("Periksa ulang reward")}</button></div>;
 if(loading)return <p className="reward-checking" role="status">{t("Memeriksa benefit akun…")}</p>;
 if(quote?.campaign)return <div className="reward-selection"><p>{quote.selected?.label??'Penawaran terbaik otomatis'}</p><small>{quote.campaign.reason??'Satu penawaran terbaik dipilih otomatis, tanpa menumpuk diskon.'}</small>{quote.campaign.oncePerCustomer&&<small>{t("1x per akun/nomor WhatsApp. Invoice yang belum dibayar juga menahan hak promo.")}</small>}{quote.campaign.budgetLimited&&<small>{t("Kuota promo diperiksa kembali sebelum invoice dibuat.")}</small>}</div>;
 if(!quote?.loggedIn||!quote.options.length)return null;
 return <div className="reward-selection">{quote.options.length>0?(quote.options.length>1||choice!=='auto'||quote.options.some(o=>o.id.startsWith('loyalty-'))?<label>{t("ELITE Rewards")}<select aria-label={t("Pilih ELITE Reward")} value={choice} onChange={e=>onChange(e.target.value)}><option value="auto">{t("Voucher terbaik otomatis digunakan")}</option>{quote.options.map(o=><option key={o.id} value={o.id} disabled={!o.applicable}>{o.label}{o.applicable?t(' · Available · −')+money(o.discount):t(' · syarat belum terpenuhi')}</option>)}<option value="none">{t("Tanpa voucher")}</option></select></label>:<p>{quote.selected?.label??'ELITE Reward tersedia'}</p>):<p>{t("ELITE Rewards")}</p>}{choice==='auto'&&quote.selected&&<small>{t("Voucher terbaik otomatis digunakan.")}</small>}{quote.options.filter(o=>!o.applicable).map(o=><small key={o.id}>{o.label}{t(": ")}{o.requirement}</small>)}</div>;
}
