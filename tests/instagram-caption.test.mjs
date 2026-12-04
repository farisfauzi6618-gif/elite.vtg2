import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {after} from 'node:test';

const dir=await mkdtemp(path.join(os.tmpdir(),'elite-caption-'));
await build({entryPoints:['modules/catalog/instagram-caption.ts'],bundle:true,platform:'node',format:'esm',outfile:dir+'/caption.mjs'});
const {instagramCaption}=await import(pathToFileURL(dir+'/caption.mjs'));
after(()=>rm(dir,{recursive:true,force:true}));
const group={id:'fixture-size',fits:['M'],tagSize:'XXL',lengthCm:66,widthCm:54,qty:1,price:215000,condition:null,defects:null};
const product={id:'fixture-internal-uuid',productCode:'EV-1234ABCD',name:'Knit Quarter Zip — Beige',brand:'Polo Ralph Lauren',price:365000,condition:'Very good.',defects:'None',status:'published',groups:[group]};
const cta='ORDER VIA WEBSITE\nKlik link di bio → Cari kode: EV-1234ABCD\n\nCek harga & stok, lalu langsung checkout di elitevtg.com\n\nAda pertanyaan? Feel free to DM us.\nOrder via Shopee : +20% Admin';
const expected='PRL Knit Quarter Zip — Beige\n\nSize Fit to M\nPanjang (Length): 66 cm\nLebar (Width): 54 cm\nCondition: Very good.\nMinus: —\n\n'+cta;

test('final caption matches approved wording, punctuation and all line breaks exactly; no price or internal ID',()=>{
 const before=structuredClone(product);assert.equal(instagramCaption(product),expected);assert.deepEqual(product,before);
 assert.doesNotMatch(expected,/Rp|365000|215000|fixture-internal|Price:|#[\w]|Shop at|Search:/);
});
test('brand mapping uses stored brands, PRL aliases, and avoids duplicating brand tokens',()=>{
 for(const brand of ['Polo Ralph Lauren','polo ralph lauren','PRL'])assert.equal(instagramCaption({...product,brand}).split('\n')[0],'PRL Knit Quarter Zip — Beige');
 for(const name of ['PRL Knit Quarter Zip','Polo Ralph Lauren Knit Quarter Zip'])assert.equal(instagramCaption({...product,name}).split('\n')[0],'PRL Knit Quarter Zip');
 assert.equal(instagramCaption({...product,brand:'Lacoste',name:'Striped Polo'}).split('\n')[0],'Lacoste Striped Polo');
 assert.equal(instagramCaption({...product,brand:'Lacoste',name:'Lacoste Striped Polo'}).split('\n')[0],'Lacoste Striped Polo');
 assert.equal(instagramCaption({...product,brand:'ACME+',name:'ACME+ Shirt'}).split('\n')[0],'ACME+ Shirt');
 assert.equal(instagramCaption({...product,brand:'Gap',name:'Gaping Knit'}).split('\n')[0],'Gap Gaping Knit');
});
for(const fit of ['M','L','XL','One size'])test('actual fit '+fit+' is independent of manufacturer tag',()=>{
 const text=instagramCaption({...product,groups:[{...group,fits:[fit],tagSize:'XXL'}]});
 assert.match(text,new RegExp('Size Fit to '+(fit==='One size'?'One Size':fit)+'\n'));assert.doesNotMatch(text,/XXL/);
});
test('measurements preserve stored numeric values and accept cm suffix once',()=>{
 for(const length of [66,'66','66 cm','66cm','66 CM'])assert.match(instagramCaption({...product,groups:[{...group,lengthCm:length}]}),/Panjang \(Length\): 66 cm\n/);
 assert.match(instagramCaption({...product,groups:[{...group,lengthCm:66.5,widthCm:'54.25 cm'}]}),/66\.5 cm\nLebar \(Width\): 54\.25 cm/);
 for(const length of [null,undefined,'',0,-2,'unknown','NaN'])assert.match(instagramCaption({...product,groups:[{...group,lengthCm:length}]}),/Panjang \(Length\): Not recorded\n/);
});
test('condition grades are retained and specific known defects are never erased',()=>{
 for(const condition of ['Excellent.','Very Good Condition','Good.'])assert.ok(instagramCaption({...product,condition}).includes('Condition: '+condition+'\n'));
 assert.match(instagramCaption({...product,defects:'Small mark on sleeve.'}),/Minus: Small mark on sleeve\.\n/);
 assert.match(instagramCaption({...product,groups:[{...group,condition:'Good.',defects:'Loose button.'}]}),/Condition: Good\.\nMinus: Loose button\./);
});
test('only explicit absence of defects becomes dash; unknown metadata stays unknown',()=>{
 for(const defects of ['None','none.','No defects','Tidak ada','Tanpa minus'])assert.match(instagramCaption({...product,defects}),/Minus: —\n/);
 const missing=instagramCaption({...product,brand:'unknown',name:'',condition:null,defects:null,groups:[{...group,fits:[],lengthCm:null,widthCm:null}]});
 assert.match(missing,/^Product details on website\n/);assert.match(missing,/Size Fit to See size options on website/);assert.match(missing,/Condition: See condition per option on website/);assert.match(missing,/Minus: See defects per option on website/);assert.doesNotMatch(missing,/Minus: —|cm cm|XXL/);
});
test('ambiguous multicolor captions share only common facts; explicit color is isolated without invented defaults',()=>{
 const multi={...product,condition:null,defects:null,colorVariants:[{id:'n',name:'Navy',active:true,condition:'Excellent',defects:'None'},{id:'b',name:'Beige',active:true,condition:'Good.',defects:'Small mark.'},{id:'x',name:'Inactive',active:false,condition:'Poor'}],defaultColorVariantId:'n',groups:[{...group,id:'n-g',colorVariantId:'n',fits:['M']},{...group,id:'b-g',colorVariantId:'b',fits:['L'],lengthCm:68},{...group,id:'x-g',colorVariantId:'x',lengthCm:100}]};
 const general=instagramCaption(multi);assert.match(general,/Size Fit to See size options on website/);assert.match(general,/Panjang \(Length\): See measurements on website/);assert.match(general,/Lebar \(Width\): 54 cm/);assert.match(general,/Condition: See condition per option on website/);assert.match(general,/Minus: See defects per option on website/);assert.doesNotMatch(general,/Excellent|Small mark|100 cm|66 cm|68 cm/);
 const beige=instagramCaption({...multi,selectedColorVariantId:'b'});assert.match(beige,/Size Fit to L\nPanjang \(Length\): 68 cm/);assert.match(beige,/Condition: Good\.\nMinus: Small mark\./);assert.doesNotMatch(beige,/Excellent|66 cm|Size Fit to M/);
 const unknown=instagramCaption({...multi,selectedColorVariantId:'b',colorVariants:multi.colorVariants.map(v=>({...v,defects:null}))});assert.match(unknown,/Minus: See defects per option on website/);assert.doesNotMatch(unknown,/Minus: —/);
 assert.throws(()=>instagramCaption({...multi,selectedColorVariantId:'x'}),/Pilihan warna/);
});
test('multiple sizes with identical facts are safe; missing facts and unavailable groups cannot pollute caption',()=>{
 const extra={...group,id:'other',qty:0,fits:['XL'],lengthCm:90,condition:'Poor',defects:'Hole'};
 assert.equal(instagramCaption({...product,groups:[group,extra]}),expected);
 assert.equal(instagramCaption({...product,groups:[group,{...group,id:'second'}]}),expected);
 const mixed=instagramCaption({...product,groups:[group,{...group,id:'second',widthCm:null}]});assert.match(mixed,/Lebar \(Width\): See measurements on website/);assert.doesNotMatch(mixed,/Lebar \(Width\): 54 cm/);
});
test('uses existing normalized public code and safely replaces only search CTA when code is absent or invalid',()=>{
 assert.equal(instagramCaption({...product,productCode:'ev1234abcd'}),expected);
 for(const code of [null,undefined,'EV-123','fixture-internal-uuid']){
  const text=instagramCaption({...product,productCode:code});assert.match(text,/Klik link di bio → Lihat koleksi di website/);assert.doesNotMatch(text,/Cari kode:|fixture-internal-uuid/);assert.ok(text.endsWith('Order via Shopee : +20% Admin'));
 }
});
test('unavailable, deleted and draft items cannot generate a misleading sales caption',()=>{
 for(const p of [{...product,status:'draft'},{...product,deletedAt:'2026-11-27'},{...product,groups:[{...group,qty:0}]}])assert.throws(()=>instagramCaption(p),/stok tersedia/);
});
test('scheduled caption states the WIB opening time instead of inviting immediate checkout',()=>{
 const text=instagramCaption({...product,orderableAt:'2099-01-01T00:00:00Z'});
 assert.equal(text,expected.replace('Cek harga & stok, lalu langsung checkout di elitevtg.com','Pemesanan dibuka 1 Jan 2099, 07.00 WIB\nCek harga & stok di elitevtg.com'));
 assert.doesNotMatch(text,/langsung checkout|Price:/);
});
test('price OFF is byte-for-byte identical by default and after an ON then OFF call',()=>{
 assert.equal(instagramCaption(product),expected);
 assert.equal(instagramCaption(product,{showPrice:false}),expected);
 assert.match(instagramCaption(product,{showPrice:true}),/Price: Rp215\.000/);
 assert.equal(instagramCaption(product,{showPrice:false}),expected);
});
test('price ON makes only the two approved changes and leaves product data intact',()=>{
 const before=structuredClone(product);
 const on=expected.replace('\n\nORDER VIA WEBSITE','\n\nPrice: Rp215.000\n\nORDER VIA WEBSITE').replace('Cek harga & stok, lalu langsung checkout','Cek stok & langsung checkout');
 assert.equal(instagramCaption(product,{showPrice:true}),on);assert.deepEqual(product,before);
 const uniqlo={...product,brand:'UNIQLO',name:'Cotton Shirt',groups:[{...group,price:125000}]};
 const random=instagramCaption(uniqlo,{showPrice:true});assert.match(random,/^UNIQLO Cotton Shirt\n/);assert.match(random,/Price: Rp125\.000\n/);assert.ok(random.endsWith('Order via Shopee : +20% Admin'));assert.doesNotMatch(random,/Rp150\.000/);
});
test('price ON reuses active parent, size and resolved-snapshot sale rules, without creating a new discount',()=>{
 const parentSale={...product,price:375000,salePrice:300000,groups:[{...group,price:null}]};
 assert.match(instagramCaption(parentSale,{showPrice:true}),/Price: Rp300\.000\n/);
 assert.match(instagramCaption({...parentSale,groups:[{...group,price:250000,salePrice:225000}]},{showPrice:true}),/Price: Rp225\.000\n/);
 assert.match(instagramCaption({...parentSale,groups:[{...group,price:250000}]},{showPrice:true}),/Price: Rp250\.000\n/);
 assert.match(instagramCaption({...parentSale,groups:[{...group,regularPrice:375000,price:300000,salePrice:300000}]},{showPrice:true}),/Price: Rp300\.000\n/);
 assert.match(instagramCaption({...parentSale,salePrice:400000},{showPrice:true}),/Price: Rp375\.000\n/);
});
test('different variant prices use only available orderable choices, or the explicitly selected color',()=>{
 const multi={...product,price:500000,salePrice:490000,saleColorsShared:false,colorVariants:[{id:'n',active:true,name:'Navy',price:375000,salePrice:300000},{id:'b',active:true,name:'Beige',price:450000},{id:'x',active:false,name:'Inactive',price:10000}],defaultColorVariantId:'b',groups:[{...group,id:'n',price:null,colorVariantId:'n'},{...group,id:'b',price:null,colorVariantId:'b'},{...group,id:'x',price:null,colorVariantId:'x'},{...group,id:'sold',price:5000,qty:0},{...group,id:'reserved',price:7000,reservedQty:1}]};
 const original=structuredClone(multi);
 assert.match(instagramCaption(multi,{showPrice:true}),/Price: Mulai dari Rp300\.000\n/);
 assert.match(instagramCaption({...multi,selectedColorVariantId:'b'},{showPrice:true}),/Price: Rp450\.000\n/);
 assert.match(instagramCaption({...multi,selectedColorVariantId:'n'},{showPrice:true}),/Price: Rp300\.000\n/);
 assert.deepEqual(multi,original);
 const same={...multi,colorVariants:multi.colorVariants.map(v=>({...v,price:375000,salePrice:300000}))};
 assert.match(instagramCaption(same,{showPrice:true}),/Price: Rp300\.000\n/);
});
test('missing or invalid active price fails clearly while copying without price remains available',()=>{
 for(const price of [null,undefined,0,-100,NaN,Infinity,1.25,'215000',1000000001]){
  const p={...product,price:null,groups:[{...group,price}]};
  assert.throws(()=>instagramCaption(p,{showPrice:true}),/Nonaktifkan “Tampilkan Harga di Caption”/);
  assert.equal(instagramCaption(p,{showPrice:false}),expected);
 }
 const mixed={...product,price:null,groups:[group,{...group,id:'unknown',price:null}]};
 assert.throws(()=>instagramCaption(mixed,{showPrice:true}),/Harga aktif belum dapat dipastikan/);
 assert.doesNotMatch(instagramCaption(mixed),/Price:/);
});
test('scheduled caption supports price ON and OFF while preserving the opening time and saved product',()=>{
 const p={...product,orderableAt:'2099-01-01T00:00:00Z'};
 const before=structuredClone(p),off=instagramCaption(p),on=instagramCaption(p,{showPrice:true});
 assert.match(on,/Price: Rp215\.000\n/);
 for(const text of [off,on]){assert.match(text,/Pemesanan dibuka 1 Jan 2099, 07\.00 WIB/);assert.match(text,/Cari kode: EV-1234ABCD/);assert.doesNotMatch(text,/langsung checkout/)}
 assert.equal(on.replace('\n\nPrice: Rp215.000',''),off);assert.deepEqual(p,before);
});
test('scheduled multicolor caption keeps prices scoped to the chosen stocked active color',()=>{
 const p={...product,orderableAt:'2099-01-01T00:00:00Z',colorVariants:[{id:'n',name:'Navy',active:true,price:300000},{id:'b',name:'Beige',active:true,price:400000},{id:'x',name:'Inactive',active:false,price:5000}],groups:[{...group,id:'n',colorVariantId:'n',price:null},{...group,id:'b',colorVariantId:'b',price:null},{...group,id:'x',colorVariantId:'x',price:null},{...group,id:'sold',qty:0,price:10000},{...group,id:'reserved',reservedQty:1,price:15000}]};
 assert.match(instagramCaption(p,{showPrice:true}),/Price: Mulai dari Rp300\.000/);
 assert.match(instagramCaption({...p,selectedColorVariantId:'b'},{showPrice:true}),/Price: Rp400\.000/);
 assert.throws(()=>instagramCaption({...p,selectedColorVariantId:'x'},{showPrice:true}),/Pilihan warna/);
});
test('scheduling does not permit draft, trash, unknown stock, SOLD or fully reserved captions',()=>{
 const scheduled={...product,orderableAt:'2099-01-01T00:00:00Z'};
 for(const changes of [{status:'draft'},{deletedAt:'2026-12-04'},{groups:[{...group,qty:0}]},{groups:[{...group,qty:null}]},{groups:[{...group,reservedQty:1}]}])for(const showPrice of [false,true])assert.throws(()=>instagramCaption({...scheduled,...changes},{showPrice}),/stok tersedia/);
 const invalid={...scheduled,price:null,groups:[{...group,price:null}]};
 assert.throws(()=>instagramCaption(invalid,{showPrice:true}),/Harga aktif belum dapat dipastikan/);assert.match(instagramCaption(invalid),/Pemesanan dibuka/);
});
test('an elapsed schedule retains the approved immediate-order caption byte for byte',()=>{
 for(const showPrice of [false,true])assert.equal(instagramCaption({...product,orderableAt:'2020-01-01T00:00:00Z'},{showPrice}),instagramCaption(product,{showPrice}));
});
test('price ON preserves safe missing-code CTA and all non-price metadata',()=>{
 const off=instagramCaption({...product,productCode:null});
 const on=instagramCaption({...product,productCode:null},{showPrice:true});
 assert.equal(on.replace('\n\nPrice: Rp215.000','').replace('Cek stok & langsung checkout','Cek harga & stok, lalu langsung checkout'),off);
 assert.match(on,/Klik link di bio → Lihat koleksi di website/);
});
