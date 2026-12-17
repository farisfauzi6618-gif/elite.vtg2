'use client';
import {useI18n} from '@/components/i18n';

import {useRef,useState} from 'react';
import {copyText} from '@/modules/order/clipboard';
import {normalizedProductCode} from '@/modules/catalog/product-code';
import {instagramCaption} from '@/modules/catalog/instagram-caption';
import {availableGroups,type Product} from '@/modules/catalog/catalog-types';
type Props={product:Product;admin?:boolean;compact?:boolean;caption?:boolean;captionDisabled?:boolean};
export function ProductCode(props:Props){return <ProductCodeControls key={props.product.id} {...props}/>;}
// A product change remounts the controls, so an earlier item's price choice cannot carry over.
function ProductCodeControls({product,admin=false,compact=false,caption=false,captionDisabled=false}:Props){const {t}=useI18n();
 const code=normalizedProductCode(product.productCode),[showPrice,setShowPrice]=useState(false),[notice,setNotice]=useState(''),[manual,setManual]=useState(''),[busy,setBusy]=useState(false),pending=useRef(false);
 if(!code)return null;
 async function copy(kind:'code'|'caption'){
  if(pending.current)return;pending.current=true;setBusy(true);setNotice('');setManual('');
  try{const text=kind==='code'?code!:instagramCaption(product,{showPrice});try{await copyText(text);setNotice(kind==='code'?'Kode disalin.':'Caption disalin. Anda dapat mengeditnya sebelum posting.');}catch{setManual(text);setNotice('Salin otomatis belum tersedia. Pilih dan salin teks berikut.');}}
  catch(e){setNotice((e as Error).message);}finally{pending.current=false;setBusy(false);}
 }
 const canCaption=product.status==='published'&&!product.deletedAt&&availableGroups(product).length>0;
 return <div className={'product-code'+(admin?' product-code-admin':'')+(compact?' product-code-compact':'')}>
  <span className="product-code-label">{admin?t('PRODUCT CODE'):t('Product Code')}</span><code>{code}</code>
  <div className="product-code-actions"><button type="button" className="text-button" disabled={busy} onClick={()=>void copy('code')}>{admin?t('Copy Code'):t('Copy')}</button>{caption&&<><button type="button" className="text-button" disabled={busy||captionDisabled||!canCaption} onClick={()=>void copy('caption')}>{t("Copy IG Caption")}</button><label className="product-caption-price"><input type="checkbox" checked={showPrice} disabled={busy||captionDisabled||!canCaption} onChange={e=>{setShowPrice(e.target.checked);setNotice('');setManual('');}}/>{t("Tampilkan Harga di Caption")}</label></>}</div>
  {caption&&captionDisabled&&<small>{t("Simpan perubahan untuk menyalin caption dari data tersimpan.")}</small>}
  {notice&&<small role="status" aria-live="polite">{notice}</small>}
  {manual&&<textarea aria-label={t("Teks untuk disalin")} readOnly value={manual} onFocus={e=>e.currentTarget.select()}/>}
 </div>;
}
