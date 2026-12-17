import en from './en.json';
import type {Locale} from './locale';
const dictionary=en as Record<string,string>;
const patterns:Array<[RegExp,string]>=[[/^(\d+) tersedia$/,'$1 available'],[/^(\d+) barang$/,'$1 items'],[/^Barang (\d+) belum diisi$/,'Item $1 is missing'],[/^Nama barang (\d+)$/,'Item $1 name'],[/^(\d+) barang terjual$/,'$1 sold pieces'],[/^(\d+) barang · (\d+) tersedia$/,'$1 pieces · $2 available'],[/^Ongkir (.+)$/,'Shipping $1']];
export function translate(locale:Locale,value:string):string{
 if(locale!=='en')return value;
 const key=value.trim(),translated=dictionary[key];
 if(translated)return value.replace(key,translated);
 // Only known UI-generated numeric messages are interpolated. Product content
 // is never passed through this translator by the product components.

 for(const [pattern,replacement] of patterns)if(pattern.test(key))return key.replace(pattern,replacement);
 return value;
}
