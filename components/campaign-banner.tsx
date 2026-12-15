'use client';
import {useEffect,useState} from 'react';
import Image from 'next/image';
import type {PublicCampaign} from '@/modules/order/campaign';
import './campaign.css';
// Server-relative boundaries; no polling or per-card requests. The next prepared
// campaign can take over in an already-open catalog without trusting device time.
export function useCampaignWindow(campaign:PublicCampaign|null|undefined,asOf?:string){
 const [clock,setClock]=useState(()=>Date.parse(asOf??'')||Date.now());
 const now=Math.max(clock,Date.parse(asOf??'')||0);
 const effective=campaign?.next&&campaign.endsAt!=null&&now>=campaign.endsAt?campaign.next:campaign;
 const enabled=effective?.enabled??effective?.active??false,startsAt=effective?.startsAt,endsAt=effective?.endsAt;
 useEffect(()=>{
  const boundary=enabled&&startsAt!=null&&endsAt!=null?(now<startsAt?startsAt:now<endsAt?endsAt:null):null;
  if(boundary==null)return;
  const started=performance.now(),timer=setTimeout(()=>setClock(now+performance.now()-started),Math.max(1,Math.min(2147483647,boundary-now+1)));
  return()=>clearTimeout(timer);
 },[now,enabled,startsAt,endsAt]);
 return {now,active:enabled&&startsAt!=null&&endsAt!=null&&now>=startsAt&&now<endsAt,campaign:effective};
}
export function CampaignBannerContent({campaign,preview=false}:{campaign:PublicCampaign;preview?:boolean}){
 const b=campaign.banner;if(!b||campaign.bannerType==='none'||!campaign.bannerType)return null;
 const image=campaign.bannerType==='image'&&campaign.bannerAssetId;
 const content=image?<Image unoptimized src={preview?'/api/admin/campaign/banner?id='+campaign.bannerAssetId:'/api/campaign/banner/'+campaign.bannerAssetId} alt={b.headline||campaign.name||'ELITE Campaign'} width={1800} height={900} className="campaign-banner-image"/>:<><span className="elite-campaign-eyebrow">{campaign.name}</span><h2>{b.headline}</h2>{b.subheadline&&<p className="elite-campaign-cap">{b.subheadline}</p>}{b.supportingText&&<p className="elite-campaign-support">{b.supportingText}</p>}</>;
 return <aside className={'elite-campaign-banner'+(image?' campaign-image-banner':'')} aria-label={campaign.name}>{image&&b.ctaHref?<a href={b.ctaHref}>{content}</a>:content}{!image&&b.ctaHref&&<a className="campaign-banner-cta" href={b.ctaHref}>{b.ctaLabel}</a>}</aside>;
}
export function CampaignBanner({campaign,asOf}:{campaign:PublicCampaign;asOf?:string}){const window=useCampaignWindow(campaign,asOf);return window.active&&window.campaign&&window.campaign.redeemable!==false?<CampaignBannerContent campaign={window.campaign}/>:null;}
