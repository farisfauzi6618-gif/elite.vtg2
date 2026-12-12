'use client';
import {useEffect,useState} from 'react';
import type {PublicCampaign} from '@/modules/order/campaign';
import './campaign.css';

// Two date-boundary timers at most; no polling or per-card requests.
export function useCampaignWindow(campaign:PublicCampaign|null|undefined,asOf?:string){
 const [clock,setClock]=useState(()=>Date.parse(asOf??'')||Date.now());
 const now=Math.max(clock,Date.parse(asOf??'')||0),enabled=campaign?.enabled??campaign?.active??false;
 const startsAt=campaign?.startsAt,endsAt=campaign?.endsAt;
 useEffect(()=>{
  if(!enabled||startsAt==null||endsAt==null)return;
  const boundary=now<startsAt?startsAt:now<endsAt?endsAt:null;
  if(boundary==null)return;
  const started=performance.now();
  const timer=setTimeout(()=>setClock(now+performance.now()-started),Math.max(1,Math.min(2147483647,boundary-now+1)));
  return()=>clearTimeout(timer);
 },[now,enabled,startsAt,endsAt]);
 return {now,active:enabled&&startsAt!=null&&endsAt!=null&&now>=startsAt&&now<endsAt};
}
export function CampaignBanner({campaign,asOf}:{campaign:PublicCampaign;asOf?:string}){
 const {active}=useCampaignWindow(campaign,asOf);if(!active)return null;
 return <aside className="elite-campaign-banner" aria-label="ELITE 12.12"><span className="elite-campaign-eyebrow">ELITE 12.12</span><h2 aria-label="12% OFF"><span className="elite-campaign-number" aria-hidden="true">12</span><span className="elite-campaign-percent" aria-hidden="true">%</span><span className="elite-campaign-off" aria-hidden="true">OFF</span></h2><p className="elite-campaign-cap">(Max 50.000)</p><div className="elite-campaign-terms"><p>Tanpa minimal pembelian</p><p>1 kali untuk 1 pelanggan</p></div></aside>;
}
