'use client';
import Image from 'next/image';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {photoUrl} from '@/modules/catalog/photo-url';
import type {CostPhotoCard,UnpricedUnit} from '@/modules/finance/photo-entry';
import {explainFinanceIssue,partyLabel} from '@/modules/finance/language';
import {Fields,Input,PartySelect,SplitFields,money,read,shares,submitForm,today,type Submit} from './client';
type Gallery={cards:CostPhotoCard[];hasMore:boolean;offset:number};
type Preferences={owner:string;kakakBps:number};
function CostPhoto({card,large=false}:{card:CostPhotoCard;large?:boolean}){
 const [failed,setFailed]=useState(false);
 return card.photoKey&&!failed?<Image unoptimized src={photoUrl(card.photoKey,large?'cardSmall':'thumb')} alt={card.name+' · '+card.color+' · '+card.size} loading={large?'eager':'lazy'} decoding="async" width={large?480:240} height={large?600:300} onError={()=>setFailed(true)}/>:<span className="finance-photo-missing">Foto belum tersedia<br/><small>{card.color} · {card.size}</small></span>;
}
function PhotoCostForm({card,history,month,primary,prefs,busy,submit,onSaved}:{card:CostPhotoCard;history:boolean;month:string;primary:boolean;prefs:Preferences|null;busy:boolean;submit:Submit;onSaved:(prefs:Preferences,next:boolean)=>void}){
 const [units,setUnits]=useState<UnpricedUnit[]>([]),[selected,setSelected]=useState<string[]>([]),[loading,setLoading]=useState(history),[hasMore,setHasMore]=useState(false),[closed,setClosed]=useState(false),[error,setError]=useState(''),[quantity,setQuantity]=useState(1),[localBusy,setLocalBusy]=useState(false);
 const submitting=useRef(false);
 useEffect(()=>{if(!history)return;const c=new AbortController();read<{units:UnpricedUnit[];hasMore:boolean;closed:boolean}>('view=unpriced&groupId='+encodeURIComponent(card.groupId)+'&month='+month,c.signal).then(v=>{if(!c.signal.aborted){setUnits(v.units);setHasMore(v.hasMore);setClosed(v.closed);setLoading(false)}}).catch(e=>{if(!c.signal.aborted){setError(explainFinanceIssue((e as Error).message));setLoading(false)}});return()=>c.abort()},[card.groupId,history,month]);
 async function save(event:FormEvent<HTMLFormElement>){
  const f=submitForm(event);if(submitting.current)return;submitting.current=true;setLocalBusy(true);setError('');
  try{
   const split=shares(f),owner=String(f.get('capitalOwner')),goNext=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='next';
   const ok=await submit({op:'photoCost',groupId:card.groupId,quantity:history?selected.length:quantity,unitCost:Number(f.get('unitCost')),additionalCost:Number(f.get('additionalCost')),capitalOwner:owner,...split,acquiredOn:String(f.get('acquiredOn')),mode:history?'historical':'inventory',month,unitIds:history?selected:[],purchaseSource:String(f.get('purchaseSource')??'')});
   if(ok)onSaved({owner,kakakBps:split.kakakBps},goNext);else setError('Belum tersimpan. Periksa pesan di halaman atau coba lagi; angka Anda tetap ada.');
  }finally{submitting.current=false;setLocalBusy(false)}
 }
 const denied=history&&(!primary||closed),canSave=!denied&&!loading&&(!history?card.unfilled>0:selected.length>0);
 return <form onSubmit={event=>void save(event)}><Fields busy={busy||localBusy}>
  <div className="finance-cost-identity"><CostPhoto key={card.photoKey} card={card} large/><div><h3>{card.name}</h3><p>{card.color} · {card.size}</p><small>{card.code}</small><p>{history?card.missingSold+' barang terjual belum ada modal':card.unfilled+' barang stok belum ada modal'}</p></div></div>
  {prefs&&<p className="finance-help">Pilihan sebelumnya: modal dari {partyLabel(prefs.owner)}, Kakak {prefs.kakakBps/100}% / Adik {(10000-prefs.kakakBps)/100}%. Periksa atau ganti sebelum menyimpan.</p>}
  {history&&<div className="finance-history-picks"><h3>Pilih barang terjual yang modalnya sama</h3>{loading?<p role="status">Memuat barang terjual…</p>:units.map(u=><label className="finance-check" key={u.id}><input type="checkbox" checked={selected.includes(u.id)} disabled={denied} onChange={e=>setSelected(v=>e.target.checked?[...v,u.id]:v.filter(id=>id!==u.id))}/><span>{u.orderRef}<small>{new Date(u.soldAt).toLocaleDateString('id-ID',{timeZone:'Asia/Jakarta'})} · barang ke-{u.unitNo} · uang penjualan {money(u.revenue)}</small></span></label>)}{hasMore&&<p>Daftar dibatasi 200 barang. Setelah disimpan, barang yang tersisa dapat dilengkapi berikutnya.</p>}<p>{selected.length} barang dipilih. Pilih hanya yang biaya dan pemilik modalnya sama.</p></div>}
  {denied?<p role="alert" className="finance-alert">{!primary?'Modal barang yang sudah terjual hanya dapat diisi melalui akun pemilik utama.':'Bulan ini sudah ditutup. Pemilik utama perlu membuka ulang bulan sebelum melengkapi modalnya.'}</p>:<>
   <Input label="Sumber barang / beli dari siapa (boleh kosong)" name="purchaseSource" maxLength={120} placeholder="Contoh: Ali, Toko Jaya, atau @supplier"/><small>Nama penjual, toko, atau supplier. Jika belum tahu, boleh dikosongkan. Catat terpisah jika sumber barang berbeda.</small>
   <Input label="Modal beli per barang (Rp)" name="unitCost" type="number" min={0} required/>
   {!history&&<label>Jumlah barang dengan modal ini<input name="quantity" type="number" min="1" max={card.unfilled} required value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/><small>Masih ada {card.unfilled} barang yang belum dicatat modalnya. Isi hanya jumlah dengan biaya dan pemilik yang sama.</small></label>}
   <PartySelect defaultValue={prefs?.owner??''}/><SplitFields initial={prefs?.kakakBps}/>
   <details open={history}><summary>Biaya tambahan dan tanggal beli</summary><Input label="Biaya tambahan per barang (Rp)" name="additionalCost" type="number" min={0} defaultValue={0} required/><Input label="Tanggal beli" name="acquiredOn" type="date" required defaultValue={history?'':today()}/></details>
   <p className="finance-help">Semua nominal di atas untuk satu barang. Isi Rp0 hanya jika benar-benar tidak ada biaya.</p>
   <div className="finance-photo-actions"><button type="submit" name="saveAction" value="stay" disabled={!canSave}>Simpan modal</button><button type="submit" name="saveAction" value="next" disabled={!canSave}>Simpan &amp; Lanjut</button></div>
  </>}
  {error&&<p role="alert" className="finance-alert">{error}</p>}
 </Fields></form>;
}
export function PhotoCostGallery({primary,month,productId,submit,busy,refreshKey,submitError}:{primary:boolean;month:string;productId:string|null;submit:Submit;busy:boolean;refreshKey:number;submitError:string}){
 const [filter,setFilter]=useState('missing'),[q,setQ]=useState(''),[offset,setOffset]=useState(0),[data,setData]=useState<Gallery|null>(null),[loadedParams,setLoadedParams]=useState(''),[loadedRefresh,setLoadedRefresh]=useState(-1),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[active,setActive]=useState<CostPhotoCard|null>(null),[prefs,setPrefs]=useState<Preferences|null>(null);
 const request=useRef(0),params='view=gallery&month='+month+'&filter='+filter+'&offset='+offset+'&q='+encodeURIComponent(q)+(productId?'&productId='+encodeURIComponent(productId):'');
 useEffect(()=>{const c=new AbortController(),version=++request.current;const timer=setTimeout(()=>{setLoading(true);void read<Gallery>(params,c.signal).then(value=>{if(!c.signal.aborted&&request.current===version){setData(value);setLoadedParams(params);setLoadedRefresh(refreshKey);setError('');setLoading(false)}}).catch(e=>{if(!c.signal.aborted){setError(explainFinanceIssue((e as Error).message));setData(null);setLoadedParams(params);setLoadedRefresh(refreshKey);setLoading(false)}})},250);return()=>{clearTimeout(timer);c.abort()}},[params,refreshKey]);
 const isLoading=loading||loadedParams!==params||loadedRefresh!==refreshKey;
 function saved(settings:Preferences,next:boolean){
  setPrefs(settings);setNotice('Modal berhasil disimpan.');
  const cards=data?.cards??[],index=cards.findIndex(c=>c.groupId===active?.groupId);
  const following=next?[...cards.slice(index+1),...cards.slice(0,Math.max(0,index))].find(c=>filter==='history'?c.missingSold>0:c.unfilled>0):null;
  setActive(following??null);if(next&&!following)setNotice('Modal berhasil disimpan. Pilih foto berikutnya dari daftar.');
 }
 return <section className="finance-photo-section"><h2>Isi modal lewat foto</h2><p>Pilih foto barang, isi modal belinya, lalu simpan. Anda tidak perlu mengingat kode barang.</p>
  <div className="finance-filters"><label>Cari barang<input type="search" value={q} disabled={busy} placeholder="Nama atau kode barang" onChange={e=>{setQ(e.target.value);setOffset(0)}}/></label><label>Tampilkan<select value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);setOffset(0);setActive(null)}}><option value="missing">Stok belum ada modal</option><option value="complete">Stok sudah ada modal</option><option value="history">Terjual, modal belum lengkap</option><option value="all">Semua barang</option></select></label></div>
  {notice&&<p role="status" className="finance-success">{notice}</p>}{error&&<p role="alert" className="finance-alert">{error}</p>}{isLoading&&<p role="status">Memuat foto barang…</p>}
  <div className="finance-photo-grid" aria-busy={isLoading}>{!isLoading&&data?.cards.map(card=><article className="finance-photo-card" key={card.groupId}><button type="button" className="finance-photo-open" disabled={busy} onClick={()=>setActive(card)} aria-label={(filter==='history'?'Lengkapi modal ':card.unfilled?'Isi modal ':'Lihat modal ')+card.name+' · '+card.color+' · '+card.size}><CostPhoto key={card.photoKey} card={card}/><span><strong>{card.name}</strong><small>{card.color} · {card.size}</small><small>{filter==='history'?card.missingSold+' terjual belum lengkap':card.stock==null?'Jumlah stok perlu diperiksa':card.stock===0?'Stok habis':card.unfilled?card.unfilled+' barang belum ada modal':'✓ Modal stok sudah dicatat'}</small><b>{filter==='history'?'Lengkapi modal':card.unfilled?'Isi modal':'Lihat modal'}</b></span></button></article>)}</div>
  {!isLoading&&!data?.cards.length&&<p>Tidak ada barang pada pilihan ini. Coba pilihan daftar lain atau ubah pencarian.</p>}
  <div className="finance-toolbar"><button disabled={busy||isLoading||!offset} onClick={()=>setOffset(v=>Math.max(0,v-24))}>Foto sebelumnya</button><span>Halaman {Math.floor(offset/24)+1}</span><button disabled={busy||isLoading||!data?.hasMore} onClick={()=>setOffset(v=>v+24)}>Foto berikutnya</button></div>
  <Dialog open={!!active} onOpenChange={open=>{if(!busy&&!open)setActive(null)}}>{active&&<DialogContent className="finance-page finance-photo-dialog" showCloseButton={false} onEscapeKeyDown={e=>{if(busy)e.preventDefault()}} onPointerDownOutside={e=>{if(busy)e.preventDefault()}}>
   <div className="finance-photo-dialog-heading"><DialogTitle>{filter==='history'?'Lengkapi modal barang terjual':'Modal barang'}</DialogTitle><button type="button" disabled={busy} onClick={()=>setActive(null)}>Tutup</button></div><DialogDescription>Periksa foto, warna, dan ukuran sebelum menyimpan modal.</DialogDescription>{submitError&&<p role="alert" className="finance-alert">{explainFinanceIssue(submitError)}</p>}
   {filter!=='history'&&active.unfilled===0?<SavedPhotoCosts card={active}/>:<PhotoCostForm key={active.groupId+':'+filter} card={active} history={filter==='history'} month={month} primary={primary} prefs={prefs} submit={submit} busy={busy} onSaved={saved}/>}
  </DialogContent>}</Dialog>
 </section>;
}
function SavedPhotoCosts({card}:{card:CostPhotoCard}){
 const [entries,setEntries]=useState<Array<{id:string;quantity:number;used:number;unit_cost:number;additional_cost:number;capital_owner:string;kakak_bps:number;purchaseSource:string|null;legacyNote:string}>>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{const c=new AbortController();read<{lots:typeof entries}>('view=lots&groupId='+encodeURIComponent(card.groupId),c.signal).then(v=>{if(!c.signal.aborted){setEntries(v.lots);setLoading(false)}}).catch(e=>{if(!c.signal.aborted){setError(explainFinanceIssue((e as Error).message));setLoading(false)}});return()=>c.abort()},[card.groupId]);
 return <><div className="finance-cost-identity"><CostPhoto key={card.photoKey} card={card} large/><div><h3>{card.name}</h3><p>{card.color} · {card.size}</p><p>{card.stock==null?'Jumlah stok belum diketahui. Periksa stok sebelum memasukkan modal.':card.stock===0?'Stok barang ini sudah habis. Modal penjualan yang belum lengkap ada pada pilihan “Terjual, modal belum lengkap”.':'Modal stok sudah dicatat. Jangan memasukkan modal yang sama lagi.'}</p></div></div>{loading&&<p role="status">Memuat catatan modal…</p>}{error&&<p role="alert">{error}</p>}{entries.slice(0,100).map(l=><p className="finance-saved-cost" key={l.id}><strong>{money(l.unit_cost+l.additional_cost)} per barang</strong><small>Sumber barang: {l.purchaseSource??'Belum diisi'}</small>{l.legacyNote&&<small>Catatan lama: {l.legacyNote}</small>}<small>Modal dari {partyLabel(l.capital_owner)} · Kakak {l.kakak_bps/100}% / Adik {(10000-l.kakak_bps)/100}% · {l.quantity-l.used} barang belum dipakai untuk menghitung penjualan</small></p>)}<p className="finance-help">Untuk perubahan, buka “Lihat atau ubah catatan modal” di bawah galeri. Perhitungan penjualan yang sudah tersimpan tetap dijaga.</p></>;
}
