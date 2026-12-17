'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {defaultMalaysiaConfig,MALAYSIA_RATE_MAX_AGE,type MalaysiaConfig} from '@/modules/order/malaysia-types';
import {MALAYSIA_FX_LABELS} from '@/modules/order/malaysia-fx-types';
export function MalaysiaSettings(){
 const [config,setConfig]=useState<MalaysiaConfig>(defaultMalaysiaConfig),[fee,setFee]=useState('18'),[rate,setRate]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[info,setInfo]=useState(''),[now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer)},[]);
 useEffect(()=>{let active=true;fetch('/api/admin/order/shipping').then(async r=>{const v=await r.json();if(!r.ok)throw Error(v.error||'Pengaturan belum dapat dibaca.');if(active){const c=v.malaysia??defaultMalaysiaConfig;setConfig(c);setFee(String(c.feeMyrSen/100));setRate(c.rateIdr?String(c.rateIdr):'');setLoaded(true)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[]);
 async function save(e:FormEvent){
  e.preventDefault();setError('');setInfo('');
  if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(fee)||!config.autoRate&&rate&&!/^\d{1,6}$/.test(rate)){setError('Isi ongkir MYR maksimal dua desimal dan kurs dalam rupiah bulat.');return}
  setBusy(true);
  try{
   const [whole,fraction='']=fee.split('.'),sen=Number(whole)*100+Number(fraction.padEnd(2,'0'));
   const r=await fetch('/api/admin/order/shipping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save-malaysia',enabled:config.enabled,feeMyrSen:sen,rateIdr:rate?Number(rate):null,revision:config.revision,autoRate:config.autoRate===true})}),v=await r.json();
   if(!r.ok)throw Error(v.error||'Pengaturan belum tersimpan.');setConfig(v.malaysia);setRate(v.malaysia.rateIdr?String(v.malaysia.rateIdr):'');setInfo('Pengaturan Malaysia tersimpan. Kurs ini hanya berlaku untuk pesanan baru.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function refreshRate(){
  setBusy(true);setError('');setInfo('');
  try{const r=await fetch('/api/admin/order/shipping',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'refresh-malaysia-rate',revision:config.revision})}),v=await r.json();if(!r.ok)throw Error(v.error||'Kurs belum dapat diperbarui.');setConfig(v.malaysia);setRate(v.malaysia.rateIdr?String(v.malaysia.rateIdr):'');setInfo(v.result.reason==='already-checked'?'Kurs sudah diperiksa. Tunggu 15 menit sebelum mencoba lagi.':v.result.reason==='ok'?'Kurs terbaru berhasil diperiksa. Invoice lama tetap sama.':v.result.reason==='disabled'?'Simpan pengaturan dengan kurs otomatis aktif terlebih dahulu.':'Kurs terakhir tetap digunakan. Periksa keterangan pembaruan di bawah.')}catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const fx=config.fx,failed=fx&&fx.status!=='ok'&&fx.status!=='checking';
 return <section className="malaysia-settings"><h2>Pengiriman Malaysia</h2><p>Ongkir tetap per pesanan, maksimal 3 barang / 1 kg. Logistik diatur manual. Pembayaran memakai QRIS existing; Reserve/DP dan promo ongkir domestik tidak berlaku.</p>
  {error&&<p role="alert" className="notice error">{error}</p>}{info&&<p role="status" className="notice success">{info}</p>}
  <form onSubmit={save}>
   <label>Ongkir (MYR)<input type="text" inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)} required disabled={busy||!loaded}/></label>
   <label className="malaysia-toggle"><input type="checkbox" checked={config.autoRate===true} disabled={busy||!loaded} onChange={e=>setConfig(c=>({...c,autoRate:e.target.checked}))}/>Perbarui kurs otomatis setiap hari</label>
   {config.autoRate&&<p>Kurs jual tertinggi pada tanggal data terbaru dari BCA e-Rate, BCA TT Counter, dan Bank Indonesia, dibulatkan ke atas. Diperiksa setiap hari pukul 14.00 WIB. Bila data gagal, basi, atau berubah lebih dari 5%, kurs terakhir tetap digunakan.</p>}
   <label>Kurs · 1 MYR berapa rupiah?<input type="text" inputMode="numeric" value={rate} readOnly={config.autoRate===true} disabled={busy||!loaded} onChange={e=>setRate(e.target.value)} placeholder={config.autoRate?'Menunggu sumber kurs':'Isi kurs manual'}/></label>
   {config.rateUpdatedAt&&<p>Terakhir dikonfirmasi: {new Date(config.rateUpdatedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</p>}
   {config.autoRate&&fx?.source&&<p>Sumber terpilih: {MALAYSIA_FX_LABELS[fx.source]}{fx.asOf?' · data '+new Date(fx.asOf).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':''}</p>}
   {config.autoRate&&fx&&<p>Pemeriksaan terakhir: {new Date(fx.attemptedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</p>}
   {config.autoRate&&failed&&<p role="status" className="notice warning">{fx.status==='anomaly'?'Perubahan kurs lebih dari 5%. Perlu pemeriksaan pemilik.':'Sumber kurs belum lengkap atau belum valid.'} Kurs terakhir dipertahankan. Anda dapat mencoba lagi atau memilih mode manual.</p>}
   {config.autoRate&&fx?.status==='checking'&&<p role="status">{now-fx.attemptedAt>15*60000?'Pemeriksaan sebelumnya belum selesai. Kurs terakhir tetap digunakan.':'Sedang memeriksa sumber kurs.'}</p>}
   {(!config.rateIdr||!config.rateUpdatedAt)&&<p className="notice warning">Kurs belum tersedia. Pembayaran Malaysia belum dapat dilanjutkan.</p>}
   {config.rateUpdatedAt&&now-config.rateUpdatedAt>MALAYSIA_RATE_MAX_AGE&&<p role="status" className="notice warning">Kurs berusia lebih dari 7 hari. Periksa dan perbarui sebelum menerima pesanan baru.</p>}
   <p>Pastikan merchant QRIS dapat menerima pembayaran Touch ’n Go dan dana diterima sebelum mengaktifkan. Invoice lama selalu memakai kurs dan nominal tersimpan.</p>
   <label className="malaysia-toggle"><input type="checkbox" checked={config.enabled} disabled={busy||!loaded} onChange={e=>setConfig(c=>({...c,enabled:e.target.checked}))}/>Aktifkan pengiriman Malaysia</label>
   <button className="primary button" disabled={!loaded||busy}>{busy?'Menyimpan…':'Simpan pengaturan Malaysia'}</button>
   {config.autoRate&&<button type="button" className="secondary button" disabled={!loaded||busy} onClick={()=>void refreshRate()}>Perbarui kurs sekarang</button>}
  </form>
 </section>;
}
