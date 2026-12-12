'use client';
import {useEffect,useState} from 'react';
import './campaign.css';
export function CampaignBanner({campaign}:{campaign:{enabled?:boolean;active:boolean;startsAt:number|null;endsAt:number|null}}){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const boundary=now<(campaign.startsAt??0)?campaign.startsAt:campaign.endsAt;if(!boundary||boundary<=now)return;const timer=setTimeout(()=>setNow(Date.now()),Math.min(2147483647,boundary-now+1));return()=>clearTimeout(timer)},[now,campaign.startsAt,campaign.endsAt]);
 if(!(campaign.enabled??campaign.active)||campaign.startsAt==null||campaign.endsAt==null||now<campaign.startsAt||now>=campaign.endsAt)return null;
 return <aside className="elite-campaign-banner" aria-label="ELITE 12.12 Website Exclusive"><span className="elite-campaign-eyebrow">ELITE 12.12 · WEBSITE EXCLUSIVE</span><h2>12% OFF</h2><p>MAX. Rp50.000 <span>· NO MINIMUM SPEND</span></p><p className="elite-campaign-period">{new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Jakarta'}).format(campaign.startsAt)}–{new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(campaign.endsAt-1)} · WIB</p><small>Otomatis untuk produk pilihan. Maks. Rp50.000 per transaksi, 1x per pelanggan. Penawaran terbaik dipilih tanpa digabung.</small><a href="#catalog">Explore the collection</a></aside>;
}
