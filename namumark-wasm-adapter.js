/* Browser adapter for the ShapeLayer Namumark C parser compiled to WebAssembly.
   The app keeps its JS parser as a compatibility fallback until parity is verified. */
(()=>{'use strict';
let modulePromise=null;
function load(){
 if(!modulePromise)modulePromise=import('./namumark-wasm.js').then(m=>(m.default||m.SeedNamumarkWasm)()).then(m=>{
  const enc=new TextEncoder();
  return {version:'wasm',render(source){
   const bytes=enc.encode(String(source));
   const input=m._malloc(bytes.length+1);
   if(!input)throw Error('WASM 메모리 할당 실패');
   let output=0;
   try{
    m.HEAPU8.set(bytes,input);m.HEAPU8[input+bytes.length]=0;
    output=m._seed_render(input,bytes.length);
    if(!output)throw Error('Namumark WASM 렌더링 실패');
    return m.UTF8ToString(output);
   }finally{m._free(input);if(output)m._seed_free(output)}
  }};
 });
 return modulePromise;
}
window.SeedNamumarkWasmReady=load().then(api=>{window.SeedNamumarkWasm=api;return api}).catch(error=>{console.warn('Namumark WASM unavailable; JS parser remains active.',error);return null});
})();