'use client';
import {useState} from 'react';
import {availableGroups,type Product} from '@/modules/catalog/catalog-types';
import {AdminPhotoExport} from './admin-photo-export';
import {ProductCode} from './product-code';
import {loadAdminPhotoKeys} from '@/modules/catalog/admin-photo-selection';
import './admin-product-actions.css';

/** Card data stays lightweight; complete galleries are requested only on export. */
export function AdminProductActions({product,disabled=false}:{product:Product;disabled?:boolean}){
 const [colorId,setColorId]=useState('');
 const colors=product.colorVariants??[],available=new Set(availableGroups(product).map(g=>g.colorVariantId));
 const preferred=colors.find(v=>v.id===product.defaultColorVariantId&&v.active&&available.has(v.id))??colors.find(v=>v.active&&available.has(v.id))??colors.find(v=>v.id===product.defaultColorVariantId)??colors[0];
 const color=colors.find(v=>v.id===colorId)??preferred;
 // Keep stored condition/defect fields intact; display-only color defaults must not enter captions.
 const captionProduct=color?{...product,selectedColorVariantId:color.id,groups:product.groups.filter(g=>g.colorVariantId===color.id)}:product;
 const identity=JSON.stringify([product.id,product.version,color?.id??null]);
 return <section className="admin-product-actions" aria-label={'Posting Instagram: '+(product.name||'Draf barang')}>
  {colors.length>0&&<label className="admin-product-action-color">Warna untuk caption & foto<select value={color?.id??''} disabled={disabled} onChange={e=>setColorId(e.target.value)}>{colors.map(v=><option key={v.id} value={v.id}>{v.name}{!v.active?' · nonaktif':!available.has(v.id)?' · stok tidak tersedia':''}</option>)}</select></label>}
  <div className="admin-product-action-buttons">
   <ProductCode key={'caption:'+identity} product={captionProduct} admin compact caption captionDisabled={disabled}/>
   <AdminPhotoExport key={'photos:'+identity} photoKeys={[]} name={product.name+(color?' '+color.name:'')} scope={color?'Hanya foto warna '+color.name+'.':'Seluruh foto pada galeri produk ini.'} disabled={disabled} loadPhotoKeys={signal=>loadAdminPhotoKeys(product.id,product.version,color?.id??null,signal)}/>
  </div>
 </section>;
}
