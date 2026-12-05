import type {Product} from './catalog-types';

type StockVersion={id:string;revision:number;reservedQty?:number};
type SavedProduct=Pick<Product,'id'|'version'|'groups'>;
export type EditorVersion={version:number;stock:StockVersion[]};
export type EditorSnapshot=Readonly<{id:string;version:number;stock:string}>;

function stockSignature(groups:readonly StockVersion[]){
 return JSON.stringify(groups.map(group=>({id:group.id,revision:group.revision,reservedQty:group.reservedQty??0})).sort((a,b)=>a.id.localeCompare(b.id)));
}

// Capture server data, never the unsaved color/size groups in the form.
export function editorSnapshot(product:SavedProduct):EditorSnapshot{
 return Object.freeze({id:product.id,version:product.version,stock:stockSignature(product.groups)});
}

export async function checkEditorRefresh<Detail extends {product:SavedProduct}>(saved:EditorSnapshot,options:{
 isCurrent:()=>boolean;
 isDirty:()=>boolean;
 readVersion:(id:string)=>Promise<EditorVersion>;
 readProduct:(id:string)=>Promise<Detail>;
 onConflict:()=>void;
 onReload:(detail:Detail)=>void;
}){
 const remote=await options.readVersion(saved.id);
 // A save, navigation or upload may have happened while this request was pending.
 if(!options.isCurrent()||remote.version===saved.version&&stockSignature(remote.stock)===saved.stock)return;
 if(options.isDirty()){options.onConflict();return;}
 const detail=await options.readProduct(saved.id);
 if(!options.isCurrent()||detail.product.id!==saved.id)return;
 // Editing may begin while the full product is loading. Preserve that work.
 if(options.isDirty()){options.onConflict();return;}
 options.onReload(detail);
}
