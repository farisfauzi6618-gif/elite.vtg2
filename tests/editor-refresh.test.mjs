import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir,rm} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
await mkdir('.test-runtime/tests',{recursive:true});
const file=path.resolve('.test-runtime/tests/editor-refresh.mjs');
await build({entryPoints:['modules/catalog/editor-refresh.ts'],bundle:true,platform:'node',format:'esm',outfile:file});
const {editorSnapshot,checkEditorRefresh}=await import(pathToFileURL(file));
after(()=>rm(file,{force:true}));
const product=()=>({id:'cap',version:7,groups:[{id:'navy',revision:3,reservedQty:0}]});
function setup(){
 const initial=product(),saved=editorSnapshot(initial);
 const state={saved,editor:structuredClone(initial),dirty:true,busy:false,remote:{version:7,stock:structuredClone(initial.groups)},conflicts:0,reloads:[],fullReads:0};
 const options={isCurrent:()=>state.saved===saved&&state.editor?.id===saved.id&&!state.busy,isDirty:()=>state.dirty,readVersion:async()=>state.remote,readProduct:async()=>{state.fullReads++;return {product:{...product(),version:8}}},onConflict:()=>state.conflicts++,onReload:detail=>state.reloads.push(detail)};
 return {state,saved,options,run:()=>checkEditorRefresh(saved,options)};
}
test('unsaved color and size groups do not turn unchanged server data into a conflict',async()=>{
 const c=setup();c.state.editor.groups.push({id:'cream',revision:0,reservedQty:0});await c.run();
 assert.equal(c.state.conflicts,0);assert.equal(c.state.fullReads,0);assert.equal(c.state.editor.groups.length,2);
});
test('local stock edits cannot mutate the saved server snapshot',async()=>{
 const c=setup();c.state.editor.groups[0].revision=99;c.state.editor.groups[0].reservedQty=10;await c.run();
 assert.equal(c.state.conflicts,0);assert.equal(c.saved.stock,editorSnapshot(product()).stock);
});
test('a real product version change still blocks dirty work',async()=>{
 const c=setup();c.state.remote.version=8;await c.run();assert.equal(c.state.conflicts,1);assert.equal(c.state.fullReads,0);
});
test('stock revision, reservation and saved group changes are protected even at the same product version',async()=>{
 for(const stock of [[{id:'navy',revision:4,reservedQty:0}],[{id:'navy',revision:3,reservedQty:1}],[{id:'navy',revision:3,reservedQty:0},{id:'brown',revision:0}],[]]){
  const c=setup();c.state.remote.stock=stock;await c.run();assert.equal(c.state.conflicts,1);
 }
});
test('stock ordering and missing zero reserved quantity do not trigger a false conflict',async()=>{
 const p={...product(),groups:[{id:'navy',revision:3},{id:'brown',revision:2,reservedQty:0}]};let conflicts=0;
 await checkEditorRefresh(editorSnapshot(p),{isCurrent:()=>true,isDirty:()=>true,readVersion:async()=>({version:7,stock:[{reservedQty:0,revision:2,id:'brown'},{reservedQty:0,revision:3,id:'navy'}]}),readProduct:async()=>{throw Error('Unnecessary full read')},onConflict:()=>conflicts++,onReload:()=>{throw Error('Unexpected reload')}});
 assert.equal(conflicts,0);
});
test('a clean editor reloads changed server data once',async()=>{
 const c=setup();c.state.dirty=false;c.state.remote.version=8;await c.run();
 assert.equal(c.state.fullReads,1);assert.equal(c.state.reloads[0].product.version,8);assert.equal(c.state.conflicts,0);
});
test('a late version response cannot flag an editor that was saved, left or switched',async()=>{
 for(const change of [s=>{s.saved=editorSnapshot({...product(),version:8})},s=>{s.editor=null},s=>{s.editor={...product(),id:'other-cap'}},s=>{s.busy=true}]){
  const c=setup();let resolve;c.options.readVersion=()=>new Promise(r=>resolve=r);const pending=c.run();change(c.state);resolve({version:8,stock:product().groups});await pending;
  assert.equal(c.state.conflicts,0);assert.equal(c.state.fullReads,0);
 }
});
test('starting to type while full data is loading preserves the local draft and warns',async()=>{
 const c=setup();c.state.dirty=false;c.state.remote.version=8;let resolve;c.options.readProduct=()=>new Promise(r=>resolve=r);
 const pending=c.run();await Promise.resolve();c.state.dirty=true;resolve({product:{...product(),version:8}});await pending;
 assert.equal(c.state.conflicts,1);assert.equal(c.state.reloads.length,0);
});
test('a late full reload cannot replace a newer save or a different editor',async()=>{
 for(const change of [s=>{s.saved=editorSnapshot({...product(),version:9})},s=>{s.editor={...product(),id:'other-cap'}},s=>{s.busy=true}]){
  const c=setup();c.state.dirty=false;c.state.remote.version=8;let resolve;c.options.readProduct=()=>new Promise(r=>resolve=r);
  const pending=c.run();await Promise.resolve();change(c.state);resolve({product:{...product(),version:8}});await pending;
  assert.equal(c.state.reloads.length,0);assert.equal(c.state.conflicts,0);
 }
});
test('after saving a new size the new server snapshot is the comparison baseline',async()=>{
 const p={...product(),version:8,groups:[...product().groups,{id:'cream',revision:0,reservedQty:0}]};let conflicts=0;
 await checkEditorRefresh(editorSnapshot(p),{isCurrent:()=>true,isDirty:()=>true,readVersion:async()=>({version:8,stock:structuredClone(p.groups)}),readProduct:async()=>{throw Error('Unnecessary full read')},onConflict:()=>conflicts++,onReload:()=>{throw Error('Unexpected reload')}});
 assert.equal(conflicts,0);
});
