// The database owns assignments. Never recompute/shorten an issued code in the UI.
const VALID=/^EV-(?:[0-9A-F]{8}|X[0-9A-F]{32}|L(?:[0-9A-F]{2}){1,400})$/;
export function normalizedProductCode(value:unknown){
 if(typeof value!=='string'||value.length>804)return null;
 const code=value.trim().toUpperCase().replace(/^EV(?!-)/,'EV-');
 return VALID.test(code)?code:null;
}
export function productCodeQuery(value:string){
 const text=value.trim(),code=normalizedProductCode(text);
 if(code)return {kind:'code' as const,code};
 const looksLike=/^EV(?:-|[0-9]|[A-F0-9]{0,8}$|X[0-9A-F]*$|L[0-9A-F]*$)/i.test(text);
 return {kind:looksLike?'invalid' as const:'text' as const,code:null};
}
export function matchesProductCode(value:unknown,query:string){const parsed=productCodeQuery(query);return parsed.kind==='text'?null:parsed.kind==='code'&&normalizedProductCode(value)===parsed.code;}
