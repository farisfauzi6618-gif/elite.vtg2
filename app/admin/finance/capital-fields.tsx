'use client';
import {useId,useState} from 'react';
import type {Party} from '@/modules/finance/types';

const standardShare=(owner:string)=>owner==='ADIK'?30:50;

/** Ownership and sharing are stored separately, including custom agreements. */
export function CapitalFields({initialOwner='',optional=false}:{initialOwner?:string;optional?:boolean}){
 const [owner,setOwner]=useState(initialOwner),[custom,setCustom]=useState(false),[percent,setPercent]=useState('50');
 const helpId=useId(),hasSplit=!!owner||custom,kakak=custom?percent:String(standardShare(owner)),adik=kakak===''?'':String(Math.round((100-Number(kakak))*100)/100);
 function choose(value:string){setOwner(value);setCustom(false)}
 return <>
  <fieldset className="finance-capital-options" aria-describedby={helpId}>
   <legend>Modal dari siapa?</legend>
   <div className="finance-capital-choices">
    {optional&&<label><input type="radio" name="capitalOwner" value="" checked={owner===''} onChange={()=>choose('')}/>Tetap seperti sebelumnya</label>}
    {(['KAKAK','ADIK'] as Party[]).map(p=><label key={p}><input type="radio" name="capitalOwner" value={p} checked={owner===p} required={!optional} onChange={()=>choose(p)}/>{p==='KAKAK'?'Kakak':'Adik'}</label>)}
   </div>
  </fieldset>
  <p id={helpId} className="finance-help" role="status">{hasSplit?`Pembagian untung: Kakak ${kakak||'…'}% · Adik ${adik||'…'}%.`:optional?'Pemilik modal dan pembagian untung setiap catatan tetap seperti sebelumnya.':'Pilih pemilik modal. Pembagian untung akan terisi otomatis.'}</p>
  {hasSplit&&<><input type="hidden" name="kakakPercent" value={kakak}/><input type="hidden" name="adikPercent" value={adik}/></>}
  {!custom?<button type="button" onClick={()=>{setPercent(String(standardShare(owner)));setCustom(true)}}>Atur pembagian khusus</button>:<div className="finance-custom-share">
   <label>Bagian untung Kakak (%)<input type="number" min="0" max="100" step="0.01" required value={percent} onChange={e=>setPercent(e.target.value)}/></label>
   <small>Bagian Adik otomatis {adik||'…'}%. Ini pembagian untung setelah modal dan biaya, bukan pembagian modal.</small>
   <button type="button" onClick={()=>setCustom(false)}>{owner?'Gunakan pembagian otomatis':'Pertahankan pembagian sebelumnya'}</button>
  </div>}
 </>;
}
