// The database owns assignments. Never recompute/shorten an issued code in the UI.
const LEGACY=/^EV-(?:[0-9A-F]{8}|X[0-9A-F]{32}|L(?:[0-9A-F]{2}){1,400})$/;
const SHORT=/^E([1-9][0-9]{0,15})$/;
export function publicProductCode(number:unknown,legacy:unknown){
 return typeof number==='number'&&Number.isSafeInteger(number)&&number>0?'E'+number:normalizedProductCode(legacy);
}
export function normalizedProductCode(value:unknown){
 if(typeof value!=='string'||value.length>804)return null;
 const code=value.trim().toUpperCase().replace(/^EV(?!-)/,'EV-');
 const short=code.match(SHORT);
 return (short&&Number.isSafeInteger(Number(short[1])))||LEGACY.test(code)?code:null;
}
export function productCodeQuery(value:string){
 const text=value.trim(),code=normalizedProductCode(text);
 if(code)return {kind:'code' as const,code};
 const looksLike=/^E(?:\s*[+-]?\d|$)/i.test(text)||/^EV(?:-|[0-9]|[A-F0-9]{0,8}$|X[0-9A-F]*$|L[0-9A-F]*$)/i.test(text);
 return {kind:looksLike?'invalid' as const:'text' as const,code:null};
}
export function matchesProductCode(value:unknown,query:string,legacy:unknown=null){
 const parsed=productCodeQuery(query);
 if(parsed.kind==='text')return null;
 return parsed.kind==='code'&&(normalizedProductCode(value)===parsed.code||(parsed.code.startsWith('EV-')&&normalizedProductCode(legacy)===parsed.code));
}
