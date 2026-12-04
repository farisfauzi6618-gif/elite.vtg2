import {availableGroups,FITS,money,type Product} from './catalog-types';
import {groupColor} from './color-variants';
import {brandLabel} from './brands';
import {normalizedProductCode} from './product-code';
import {transactionPrice} from './sale-price';
import {orderingLocked,scheduleLabel} from './product-schedule';

const clean=(value:unknown)=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
const escapePattern=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function captionTitle(p:Product){
 const stored=clean(p.brand),prl=/^(?:polo ralph lauren|prl)$/i.test(stored);
 const brand=prl?'PRL':/^(?:unknown|uknown|unknow|-|brand belum diketahui)$/i.test(stored)?'':brandLabel(stored);
 const name=prl?clean(p.name).replace(/\bpolo ralph lauren\b/gi,'PRL'):clean(p.name);
 const hasBrand=brand&&new RegExp('(?:^|[^\\p{L}\\p{N}])'+escapePattern(brand)+'(?=$|[^\\p{L}\\p{N}])','iu').test(name);
 return (hasBrand?name:[brand,name].filter(Boolean).join(' '))||'Product details on website';
}
function common(values:string[],fallback:string){
 return values.length&&values.every(value=>value&&value.toLowerCase()===values[0].toLowerCase())?values[0]:fallback;
}
function measurement(value:unknown){
 const match=String(value??'').trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*cm)?$/i);
 return match&&Number(match[1].replace(',','.'))>0?match[1]+' cm':'';
}
function defects(value:unknown){
 const text=clean(value);
 return /^(?:none|no defects?|no flaws?|tidak ada(?: minus| cacat)?|tanpa (?:minus|cacat)|—)[.!]?$/i.test(text)?'—':text;
}

// Caption preparation may precede ordering. Keep actual stock/color eligibility;
// the checkout service independently enforces the product's opening time.
export function instagramCaption(parent:Product,{showPrice=false}:{showPrice?:boolean}={}){
 const selected=parent.selectedColorVariantId?(parent.colorVariants??[]).find(v=>v.id===parent.selectedColorVariantId&&v.active):null;
 if(parent.selectedColorVariantId&&!selected)throw Error('Pilihan warna tidak tersedia.');
 const p=selected?{...parent,groups:parent.groups.filter(g=>g.colorVariantId===selected.id)}:parent;
 const groups=availableGroups(p);
 if(p.status!=='published'||p.deletedAt||!groups.length)throw Error('Caption hanya tersedia untuk barang terbit dengan stok tersedia.');
 let priceLines:string[]=[];
 if(showPrice){
  const prices=groups.map(g=>transactionPrice(p,g));
  if(!prices.every((price):price is number=>price!=null&&Number.isSafeInteger(price)&&price>0&&price<=1000000000))throw Error('Harga aktif belum dapat dipastikan untuk semua pilihan yang bisa dipesan. Nonaktifkan “Tampilkan Harga di Caption” untuk menyalin tanpa harga.');
  const lowest=Math.min(...prices),different=prices.some(price=>price!==lowest);
  priceLines=['',`Price: ${different?'Mulai dari ':''}${money(lowest).replace(/\s/g,'')}`];
 }
 const fit=common(groups.map(g=>FITS.filter(f=>g.fits.includes(f)).map(f=>f==='One size'?'One Size':f).join(' / ')),'See size options on website');
 const length=common(groups.map(g=>measurement(g.lengthCm)),groups.every(g=>!measurement(g.lengthCm))?'Not recorded':'See measurements on website');
 const width=common(groups.map(g=>measurement(g.widthCm)),groups.every(g=>!measurement(g.widthCm))?'Not recorded':'See measurements on website');
 // Resolve from stored fields: selectedColorProduct's display-only default "None" must not invent an absence of defects.
 const condition=common(groups.map(g=>clean(g.condition??groupColor(parent,g)?.condition??parent.condition)),'See condition per option on website');
 const minus=common(groups.map(g=>defects(g.defects??groupColor(parent,g)?.defects??parent.defects)),'See defects per option on website');
 const code=normalizedProductCode(parent.productCode);
 const ordering=orderingLocked(p)?['Pemesanan dibuka '+scheduleLabel(p.orderableAt!),'Cek harga & stok di elitevtg.com']:[showPrice?'Cek stok & langsung checkout di elitevtg.com':'Cek harga & stok, lalu langsung checkout di elitevtg.com'];
 return [captionTitle(parent),'',`Size Fit to ${fit}`,`Panjang (Length): ${length}`,`Lebar (Width): ${width}`,`Condition: ${condition}`,`Minus: ${minus}`,...priceLines,'','ORDER VIA WEBSITE',code?`Klik link di bio → Cari kode: ${code}`:'Klik link di bio → Lihat koleksi di website','',...ordering,'','Ada pertanyaan? Feel free to DM us.','Order via Shopee : +20% Admin'].join('\n');
}
