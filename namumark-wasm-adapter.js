/* Browser adapter for ShapeLayer's Namumark C parser compiled to WASM. */
(()=>{'use strict';
let ready=null;
function load(){
 if(!ready)ready=import('./assets/namumark/namumark.mjs').then(async m=>{
  const factory=m.default||m.createNamumarkModule;
  if(typeof factory!=='function')throw Error('WASM module factory를 찾을 수 없습니다.');
  const mod=await factory({locateFile:path=>new URL('./assets/namumark/'+path,document.baseURI).href});
  return {
   version:mod.UTF8ToString(mod._nm_lib_version()),
   renderHtml(source){
    const bytes=new TextEncoder().encode(String(source));
    const ptr=mod._malloc(bytes.length||1);
    if(!ptr)throw Error('WASM 메모리 할당 실패');
    try{
     if(bytes.length)mod.HEAPU8.set(bytes,ptr);
     const status=mod._nm_render(ptr,bytes.length,0);
     if(status!==0)throw Error(mod.UTF8ToString(mod._nm_status_message(status)));
     const out=mod._nm_last_output_ptr(),size=mod._nm_last_output_size();
     return new TextDecoder('utf-8').decode(mod.HEAPU8.slice(out,out+size));
    }finally{mod._nm_free_last();mod._free(ptr)}
   },
   renderAstJson(source){
    const bytes=new TextEncoder().encode(String(source)),ptr=mod._malloc(bytes.length||1);
    if(!ptr)throw Error('WASM 메모리 할당 실패');
    try{if(bytes.length)mod.HEAPU8.set(bytes,ptr);const status=mod._nm_render(ptr,bytes.length,1);if(status!==0)throw Error(mod.UTF8ToString(mod._nm_status_message(status)));const out=mod._nm_last_output_ptr(),size=mod._nm_last_output_size();return new TextDecoder('utf-8').decode(mod.HEAPU8.slice(out,out+size))}
    finally{mod._nm_free_last();mod._free(ptr)}
   }
  };
 });
 return ready;
}
window.SeedNamumarkWasmReady=load().then(api=>{window.SeedNamumarkWasm=api;return api}).catch(error=>{console.warn('Namumark WASM unavailable; using JS compatibility parser.',error);return null});
})();