import {availableGroups,displayPrice,FITS,type Product} from './catalog-types';
import {groupColor,selectedColorProduct} from './color-variants';
import {transactionPrice} from './sale-price';
import {normalizedProductCode} from './product-code';
import {orderingLocked,scheduleLabel} from './product-schedule';
export function instagramCaption(parent:Product,now=Date.now()){
 const code=normalizedProductCode(parent.productCode);if(!code)throw Error('Kode tersedia setelah barang terbit dan memiliki stok tersedia.');
 const selected=parent.selectedColorVariantId?(parent.colorVariants??[]).find(v=>v.id===parent.selectedColorVariantId&&v.active):null;
 if(parent.selectedColorVariantId&&!selected)throw Error('Pilihan warna tidak tersedia.');
 const p=selected?selectedColorProduct(parent,selected.id):parent,groups=availableGroups(p),available=p.status==='published'&&!p.deletedAt&&groups.length>0;
 const sizes=FITS.filter(f=>groups.some(g=>g.fits.includes(f))),knownSize=groups.length>0&&groups.every(g=>g.fits.length>0);
 const conditions=groups.map(g=>(g.condition??groupColor(p,g)?.condition??p.condition)?.trim()).filter((s):s is string=>!!s),distinct=[...new Set(conditions)];
 const condition=!groups.length||conditions.length!==groups.length?'Lihat kondisi setiap pilihan di website':distinct.length===1?distinct[0]:'Bervariasi: '+distinct.join(' / ');
 const price=groups.length&&groups.every(g=>transactionPrice(p,g)!=null)?displayPrice(p):'Lihat harga setiap pilihan di website';
 const locked=orderingLocked(p,now),status=!available?'Status: Tidak tersedia untuk dibeli':locked?'Mulai bisa dipesan: '+scheduleLabel(p.orderableAt!):null;
 return [p.name.trim()||'ELITE.VTG',selected?'Color: '+selected.name:null,'',`Size: ${knownSize?sizes.join(' / '):'Lihat ukuran aktual di website'}`,`Condition: ${condition}`,`Price: ${price}`,status,'',`Code: ${code}`,'',available&&!locked?'Shop at elitevtg.com':'Info at elitevtg.com',`Search: ${code}`].filter(x=>x!==null).join('\n');
}
