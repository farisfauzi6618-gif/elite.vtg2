import type {MalaysiaFxObservation,MalaysiaFxSource} from './malaysia-fx-types';
export const MALAYSIA_FX_URLS={bca:'https://www.bca.co.id/id/informasi/kurs',bi:'https://www.bi.go.id/id/statistik/informasi-kurs/transaksi-bi/default.aspx'} as const;
export const FX_SOURCE_MAX_AGE=5*86400000;
const MAX_HTML_BYTES=1_500_000;
const months=['jan','feb','mar','apr','mei','jun','jul','agu','sep','okt','nov','des'];
function clean(html:string){return html.replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160|#x0*a0);/gi,' ').replace(/\s+/g,' ').trim()}
function sourceTime(value:string){
 const match=clean(value).match(/\b(\d{1,2})\s+([A-Za-z]+)\s+(20\d{2})(?:\s*\/\s*(\d{2})[.:](\d{2})\s+WIB)?\b/);
 if(!match)throw Error('Source date missing');
 const [,day,month,year,hour='00',minute='00']=match,monthIndex=months.indexOf(month.toLowerCase().slice(0,3));
 if(monthIndex<0)throw Error('Source month invalid');
 const stamp=Date.UTC(Number(year),monthIndex,Number(day),Number(hour)-7,Number(minute)),local=new Date(stamp+7*3600000);
 if(local.getUTCFullYear()!==Number(year)||local.getUTCMonth()!==monthIndex||local.getUTCDate()!==Number(day)||Number(hour)>23||Number(minute)>59)throw Error('Source date invalid');
 return stamp;
}
function cents(value:string){const text=clean(value);if(!/^(?:\d{1,3}(?:\.\d{3})+|\d{1,5}),\d{2}$/.test(text))throw Error('Source number format changed');const amount=Number(text.replaceAll('.','').replace(',',''));if(!Number.isSafeInteger(amount)||amount<200000||amount>1000000)throw Error('Source rate out of bounds');return amount}
function rows(html:string){return html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)??[]}
function cells(row:string){return [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>clean(x[1]))}
export function parseBcaMyr(html:string):MalaysiaFxObservation[]{
 const matching=rows(html).filter(row=>/\bcode\s*=\s*["']MYR["']/i.test(row));if(matching.length!==1)throw Error('MYR source row missing or ambiguous');
 const head=html.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i)?.[1];if(!head)throw Error('Source header missing');
 const headers=[...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(x=>clean(x[1]));
 const result:MalaysiaFxObservation[]=[];
 for(const [field,label,source] of [['TTCounter-sell','TT Counter','bca_tt_sell'],['eRate-sell','e-Rate','bca_erate_sell']] as const){
  const values=[...matching[0].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)].filter(x=>new RegExp('\\brate-type\\s*=\\s*["\']'+field+'["\']','i').test(x[1]));
  const date=headers.filter(text=>text.startsWith(label+' '));if(values.length!==1||date.length!==1)throw Error('Source sell column missing or ambiguous');
  result.push({source,rateCents:cents(values[0][2]),asOf:sourceTime(date[0])});
 }
 return result;
}
export function parseBiMyr(html:string):MalaysiaFxObservation[]{
 if(!rows(html).some(row=>[...row.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(x=>clean(x[1])).join('|')==='Mata Uang|Nilai|Kurs Jual|Kurs Beli|Grafik'))throw Error('BI source columns changed');
 const matching=rows(html).map(cells).filter(c=>c[0]==='MYR'&&c.length>=4);if(matching.length!==1||matching[0][1]!=='1,00')throw Error('BI MYR row/unit missing or ambiguous');
 const dates=[...clean(html).matchAll(/Update Terakhir\s+(\d{1,2}\s+[A-Za-z]+\s+20\d{2})/gi)];if(dates.length!==1)throw Error('BI source date missing or ambiguous');
 return [{source:'bi_sell',rateCents:cents(matching[0][2]),asOf:sourceTime(dates[0][1])}];
}
export function chooseMalaysiaFx(observations:MalaysiaFxObservation[],previousRate:number|null,now:number){
 const expected:MalaysiaFxSource[]=['bca_tt_sell','bca_erate_sell','bi_sell'];
 if(observations.length!==3||expected.some(id=>observations.filter(o=>o.source===id).length!==1))return {status:'incomplete' as const};
 if(observations.some(o=>!Number.isSafeInteger(o.asOf)||now-o.asOf>FX_SOURCE_MAX_AGE||o.asOf>now+5*60000||!Number.isSafeInteger(o.rateCents)||o.rateCents<200000||o.rateCents>1000000))return {status:'stale' as const};
 const newestDay=observations.map(o=>fxDay(o.asOf)).sort().at(-1)!;
 const newest=observations.filter(o=>fxDay(o.asOf)===newestDay).sort((a,b)=>b.rateCents-a.rateCents||a.source.localeCompare(b.source));
 const chosen=newest[0],lowest=newest.at(-1)!;
 if((chosen.rateCents-lowest.rateCents)*100>lowest.rateCents*5)return {status:'anomaly' as const};
 const rateIdr=Math.ceil(chosen.rateCents/100);
 if(previousRate&&Math.abs(rateIdr-previousRate)*100>previousRate*5)return {status:'anomaly' as const};
 return {status:'ok' as const,rateIdr,chosen};
}
export async function fetchMalaysiaFx(fetcher:typeof fetch=fetch):Promise<MalaysiaFxObservation[]>{
 const read=async(key:keyof typeof MALAYSIA_FX_URLS)=>{
  const response=await fetcher(MALAYSIA_FX_URLS[key],{cache:'no-store',redirect:'error',headers:{Accept:'text/html','User-Agent':'ELITE.VTG exchange-rate checker'},signal:AbortSignal.timeout(8000)});
  if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('text/html')||Number(response.headers.get('content-length')??0)>MAX_HTML_BYTES)throw Error('Source unavailable');
  const reader=response.body?.getReader();if(!reader)throw Error('Source body unavailable');
  const decoder=new TextDecoder();let size=0,html='';
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_HTML_BYTES)throw Error('Source too large');html+=decoder.decode(part.value,{stream:true})}html+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
  return key==='bca'?parseBcaMyr(html):parseBiMyr(html);
 };
 const responses=await Promise.allSettled([read('bca'),read('bi')]);
 return responses.flatMap(result=>result.status==='fulfilled'?result.value:[]);
}
export const fxDay=(stamp:number)=>new Date(stamp+7*3600000).toISOString().slice(0,10);
