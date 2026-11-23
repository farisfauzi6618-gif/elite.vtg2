/** Distinguishes new supplier entries from old free-form notes without rewriting records. */
const tag='elite-finance-purchase-source-v1';
export function purchaseSourceNote(source:string,note=''){
 return JSON.stringify({type:tag,source:source.trim(),note});
}
export function readPurchaseSource(value:string):{purchaseSource:string|null;legacyNote:string}{
 try{
  const data=JSON.parse(value);
  if(data&&typeof data==='object'&&data.type===tag&&typeof data.source==='string'&&data.source.length<=120&&typeof data.note==='string')return {purchaseSource:data.source||null,legacyNote:data.note};
 }catch{}
 return {purchaseSource:null,legacyNote:value};
}
