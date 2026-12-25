/* The Seed Engine — independent Namumark parser core
 * No runtime dependency. Safe-by-default HTML generation.
 */
(()=>{'use strict';
const VERSION='0.1.0';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const balanced=(s,pos,open,close)=>{
 let depth=1,quote='',escape=false;
 for(let i=pos+open.length;i<s.length;i++){
  const c=s[i];
  if(escape){escape=false;continue}
  if(c==='\\'){escape=true;continue}
  if(quote){if(c===quote)quote='';continue}
  if(c==='"'||c==="'"){quote=c;continue}
  if(s.startsWith(open,i)){depth++;i+=open.length-1;continue}
  if(s.startsWith(close,i)){if(--depth===0)return {body:s.slice(pos+open.length,i),end:i+close.length};i+=close.length-1}
 }
 return null;
};
const splitArgs=s=>{
 const out=[];let part='',depth=0,q='',escape=false;
 for(const c of String(s)){if(escape){part+=c;escape=false;continue}if(c==='\\'){part+=c;escape=true;continue}if(q){part+=c;if(c===q)q='';continue}if(c==='"'||c==="'"){q=c;part+=c;continue}if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth=Math.max(0,depth-1);if(c===','&&depth===0){out.push(part.trim());part=''}else part+=c}
 if(part.trim()||out.length)out.push(part.trim());return out;
};
const safeStyle=(raw,filter)=>{
 if(filter)return filter(raw);
 const allow=new Set(['color','background-color','border','border-top','border-bottom','border-left','border-right','border-radius','padding','margin','text-align','font-size','font-weight','width','max-width','min-width','line-height','letter-spacing']);
 return String(raw||'').split(';').map(x=>{const i=x.indexOf(':');if(i<1)return '';let k=x.slice(0,i).trim().toLowerCase(),v=x.slice(i+1).trim();if(!allow.has(k)||!v||/url\s*\(|expression|javascript|@import|position|z-index/i.test(v))return '';return k+':'+v}).filter(Boolean).join(';');
};
function render(source,ctx={}){
 const docs=ctx.docs||{},footnotes=[],headings=[],maxDepth=16;
 const include=(text,stack=[])=>String(text).replace(/\[include\(([\s\S]*?)\)\]/gi,(whole,arg)=>{
  const a=splitArgs(arg),name=(a.shift()||'').trim(),doc=docs[name];
  if(!name)return '[틀 이름 누락]';if(stack.includes(name))return '[순환 include]';if(stack.length>=12)return '[include 깊이 제한]';if(!doc)return '[문서 없음: '+name+']';
  const params={};for(const p of a){const i=p.indexOf('=');if(i>0)params[p.slice(0,i).trim()]=p.slice(i+1).trim()}
  let body=String(doc.text||'').replace(/\{\{\{([가-힣A-Za-z0-9_]+)(?:\|([\s\S]*?))?\}\}\}/g,(m,k,d)=>params[k]??d??'');
  body=body.replace(/@([가-힣A-Za-z0-9_]+)@/g,(m,k)=>params[k]??'');
  return include(body,[...stack,name]);
 });
 const inline=(input,depth=0)=>{
  if(depth>maxDepth)return esc(input);
  const s=String(input),out=[];let i=0;
  while(i<s.length){
   let r=s.slice(i),m,x;
   if(r.startsWith('\\\\')){out.push('<br>');i+=2;continue}
   if(r.startsWith('{{{')){
    x=balanced(s,i,'{{{','}}}');
    if(x){let b=x.body,z=b.match(/^(#[\\w-]+|[+-][1-5])\\s+([\\s\\S]*)$/),sm=b.match(/^#([\\w-]+)\\|bg=(#[\\da-fA-F]{3,8}|[a-zA-Z]+)\\|size=([\\d.]+(?:px|em|rem|%))\\s+([\\s\\S]*)$/);
     if(sm)out.push('<span style="color:'+esc(sm[1])+';background-color:'+esc(sm[2])+';font-size:'+esc(sm[3])+'">'+inline(sm[4],depth+1)+'</span>');
     else if(z){let css=z[1][0]==='#'?'color:'+z[1]:'font-size:'+Math.max(8,15+Number(z[1])*2)+'px';out.push('<span style="'+esc(css)+'">'+inline(z[2],depth+1)+'</span>')}
     else out.push('<code>'+esc(b)+'</code>');i=x.end;continue;
    }
   }
   if(r.startsWith('[[')){
    x=balanced(s,i,'[[',']]');
    if(x){let a=splitArgs(x.body); // links split on first pipe, not commas
     let raw=x.body,cut=raw.indexOf('|'),name=(cut<0?raw:raw.slice(0,cut)).trim(),label=cut<0?name:raw.slice(cut+1);
     out.push('<a href="#" data-doc="'+esc(name)+'">'+inline(label,depth+1)+'</a>');i=x.end;continue}
   }
   if((m=r.match(/^\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/i))){out.push('<a href="'+esc(m[1])+'" target="_blank" rel="noopener noreferrer">'+inline(m[2]||m[1],depth+1)+'</a>');i+=m[0].length;continue}
   if((m=r.match(/^\[\*([\s\S]*?)\]/))){footnotes.push(m[1].trim());let n=footnotes.length;out.push('<sup id="fnref-'+n+'"><a href="#fn-'+n+'">['+n+']</a></sup>');i+=m[0].length;continue}
   if((m=r.match(/^\[ruby\(([\s\S]*?)\)\]/i))){let a=splitArgs(m[1]);out.push('<ruby>'+inline(a[0]||'',depth+1)+'<rt>'+esc(a[1]||'')+'</rt></ruby>');i+=m[0].length;continue}
   if((m=r.match(/^\[(date|datetime|br|pagecount|목차|각주)(?:\(([^)]*)\))?\]/i))){let k=m[1].toLowerCase(),arg=(m[2]||'').trim(),d=new Date(),count=Object.keys(docs).filter(n=>!arg||n.startsWith(arg+':')||(arg==='문서'&&!n.includes(':'))).length;out.push(k==='br'?'<br>':k==='목차'?'%%TOC%%':k==='각주'?'%%FN%%':k==='pagecount'?String(count):k==='date'?d.toLocaleDateString('ko-KR'):d.toLocaleString('ko-KR'));i+=m[0].length;continue}
   if((m=r.match(/^\[dday\(([^)]*)\)\]/i))){let d=new Date(m[1]+'T00:00:00'),now=new Date();now.setHours(0,0,0,0);out.push(Number.isNaN(+d)?'[잘못된 날짜]':String(Math.ceil((d-now)/86400000)));i+=m[0].length;continue}
   const fmts=[[/^'''([\s\S]+?)'''/,'strong'],[/^''([\s\S]+?)''/,'em'],[/^__([\s\S]+?)__/,'u'],[/^~~([\s\S]+?)~~/,'del'],[/^\^\^([\s\S]+?)\^\^/,'sup'],[/^,,([\s\S]+?),,/,'sub']];
   let done=false;for(const [re,tag] of fmts){m=r.match(re);if(m){out.push('<'+tag+'>'+inline(m[1],depth+1)+'</'+tag+'>');i+=m[0].length;done=true;break}}if(done)continue;
   out.push(esc(s[i++]));
  }
  return out.join('');
 };
 const lines=include(source).replace(/\r/g,'').split('\n');
 const block=(start)=>{
  let depth=1,body=[];
  for(let j=start+1;j<lines.length;j++){
   let line=lines[j],opens=(line.match(/\{\{\{/g)||[]).length,closes=(line.match(/\}\}\}/g)||[]).length;
   if(depth+opens-closes<=0){let p=line.lastIndexOf('}}}');if(p>0)body.push(line.slice(0,p));return {body,end:j}}
   depth+=opens-closes;body.push(line);
  }
  return {body,end:lines.length-1};
 };
 const blocks=(arr,level=0)=>{
  if(level>maxDepth)return '<p>[중첩 깊이 제한]</p>';
  let out=[],para=[],rows=[],lists=[];
  const flushP=()=>{if(para.length){out.push('<p>'+para.map(x=>inline(x)).join('<br>')+'</p>');para=[]}};
  const flushT=()=>{if(rows.length){out.push('<table><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+inline(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table>');rows=[]}};
  const closeL=()=>{while(lists.length)out.push('</'+lists.pop()+'>')};
  const flush=()=>{flushP();flushT();closeL()};
  for(let i=0;i<arr.length;i++){
   let raw=arr[i],s=raw.trim(),m;
   if(s.startsWith('{{{#!')){
    flush();let h=s.match(/^\{\{\{#!(wiki|folding|dark-style|syntax)\b([\s\S]*)$/i);
    if(h){let b=block(i);i=b.end;let kind=h[1].toLowerCase();
     if(kind==='folding')out.push('<details class="fold"><summary>'+inline(h[2].trim()||'펼치기')+'</summary><div class="foldbody">'+blocks(b.body,level+1)+'</div></details>');
     else if(kind==='syntax'){let lang=esc((h[2].trim().split(/\s+/)[0]||'text').toLowerCase());out.push('<div class="syntax-label">'+lang+'</div><pre class="syntax"><code>'+esc(b.body.join('\n'))+'</code></pre>')}
     else {let sm=h[2].match(/style\s*=\s*["']([^"']*)["']/i),dm=h[2].match(/dark-style\s*=\s*["']([^"']*)["']/i),css=safeStyle(sm?.[1],ctx.style),dark=safeStyle(dm?.[1],ctx.style);out.push('<div class="wiki-box"'+(css?' style="'+esc(css)+'" data-base-style="'+esc(css)+'"':'')+(dark?' data-dark-style="'+esc(dark)+'"':'')+'>'+blocks(b.body,level+1)+'</div>')}
     continue;
    }
   }
   if(s==='{{{'){flush();let b=block(i);i=b.end;out.push('<pre><code>'+esc(b.body.join('\n'))+'</code></pre>');continue}
   if(/^\[목차\]$|^\[tableofcontents\]$/i.test(s)){flush();out.push('%%TOC%%');continue}
   if(/^\[각주\]$|^\[footnote\]$/i.test(s)){flush();out.push('%%FN%%');continue}
   if((m=s.match(/^(={1,6})\s*(.*?)\s*\1$/))){flush();let id='section-'+(headings.length+1);headings.push({level:m[1].length,title:m[2],id});out.push('<h'+m[1].length+' id="'+id+'">'+inline(m[2])+'</h'+m[1].length+'>');continue}
   if(s.startsWith('||')&&s.endsWith('||')){flushP();closeL();rows.push(s.slice(2,-2).split('||').map(x=>x.trim()));continue}else flushT();
   if((m=raw.match(/^(\*+)\s*(.*)$/))||(m=raw.match(/^(\d+)\.\s+(.*)$/))){flushP();let ordered=/^\d/.test(m[1]),depth=ordered?1:m[1].length,tag=ordered?'ol':'ul';while(lists.length>depth)out.push('</'+lists.pop()+'>');while(lists.length<depth){out.push('<'+tag+'>');lists.push(tag)}if(lists.length&&lists[lists.length-1]!==tag){out.push('</'+lists.pop()+'>','<'+tag+'>');lists.push(tag)}out.push('<li>'+inline(m[2])+'</li>');continue}else closeL();
   if(s.startsWith('>')){flushP();out.push('<blockquote>'+inline(s.replace(/^>+\s?/,''))+'</blockquote>');continue}
   if(/^----{2,7}$/.test(s)){flushP();out.push('<hr>');continue}
   if(!s){flushP();continue}
   para.push(raw);
  }
  flush();return out.join('\n');
 };
 let html=blocks(lines),toc='<nav class="toc"><div class="toc-title">목차</div><ol>'+headings.map(h=>'<li style="margin-left:'+((h.level-1)*12)+'px"><a href="#'+h.id+'">'+inline(h.title)+'</a></li>').join('')+'</ol></nav>';
 const fn=()=>'<div class="footnotes"><b>각주</b><ol>'+footnotes.map((f,i)=>'<li id="fn-'+(i+1)+'">'+inline(f)+' <a href="#fnref-'+(i+1)+'">↩</a></li>').join('')+'</ol></div>';
 html=html.replace(/%%TOC%%/g,toc).replace(/%%FN%%/g,fn());if(footnotes.length&&!html.includes('class="footnotes"'))html+=fn();
 return {html,headings,footnotes,version:VERSION};
}
window.SeedNamumark={version:VERSION,render,escape:esc};
})();