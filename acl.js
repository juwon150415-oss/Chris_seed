/* Chris Seed ACL engine — local policy evaluator.
 * The static GitHub Pages build is a single-browser profile, not server authentication.
 */
(()=>{'use strict';
const PERMISSIONS=[
'developer','admin','grant','aclgroup','nsacl','manage_thread','delete_thread','login_history','api_access',
'no_force_captcha','batch_revert','mark_troll_revision','aclgroup_hidelog','hideip','delete_edit_request',
'hide_document_history_log','hide_revision','edit_protected_file','skip_captcha','config','lock_document'
];
const ACTIONS=['read','edit','create','delete','move','upload','discuss','history','acl'];
const fresh=()=>({version:1,owner:null,users:{},groups:{},docRules:{},nsRules:{},logs:[]});
function normalize(s){s=s&&typeof s==='object'?s:fresh();s.version=1;s.users=s.users||{};s.groups=s.groups||{};s.docRules=s.docRules||{};s.nsRules=s.nsRules||{};s.logs=Array.isArray(s.logs)?s.logs:[];return s}
function roles(s,u){return new Set((s.users[u]?.permissions||[]).concat(Object.entries(s.groups).filter(([g,v])=>(v.members||[]).includes(u)).flatMap(([g,v])=>v.permissions||[])))}
function has(s,u,p){let r=roles(s,u);return r.has('developer')||r.has('admin')||r.has(p)}
function subjectMatches(subject,u,s,doc){const user=s.users[u]||{};if(subject==='any')return true;if(subject==='member')return !!s.users[u];if(subject==='member_signup_15days_ago')return !!user.createdAt&&(Date.now()-Date.parse(user.createdAt)>=15*86400000);if(subject==='contributor')return !!user.contributed;if(subject==='mobile_verified_member'||subject==='auto_verified_member')return (user.flags||[]).includes(subject);if(subject==='match_username_and_document_title')return String(doc||'').replace(/^사용자:/,'')===u;if(subject==='user:'+u)return true;if(subject.startsWith('group:'))return (s.groups[subject.slice(6)]?.members||[]).includes(u);if(subject.startsWith('perm:'))return has(s,u,subject.slice(5));return false}
function decide(rules,u,s,doc){if(!Array.isArray(rules)||!rules.length)return null;for(const r of rules){if(subjectMatches(r.subject,u,s,doc))return r.effect==='deny'?false:true}return null}
function can(s,u,action,doc){s=normalize(s);if(has(s,u,'developer')||has(s,u,'admin'))return true;
 const ns=String(doc||'').includes(':')?String(doc).split(':')[0]:'일반';
 const nsRules=s.nsRules[ns]?.[action],docRules=s.docRules[doc]?.[action];
 const matches=(rules)=>{if(!Array.isArray(rules))return [];return rules.filter(r=>subjectMatches(r.subject,u,s,doc))};
 const all=[...matches(docRules),...matches(nsRules)];
 if(all.some(r=>r.effect==='deny'))return false;
 if(matches(docRules).some(r=>r.effect==='allow'))return true;
 if(matches(nsRules).some(r=>r.effect==='allow'))return true;
 return true;
}
function log(s,actor,target,action,detail){s.logs.unshift({time:new Date().toISOString(),actor,target,action,detail});s.logs=s.logs.slice(0,500)}
function grant(s,actor,target,permission,enabled){s=normalize(s);if(!target||target.includes('/')||target.startsWith('IP:'))throw Error('권한 대상은 사용자 계정명이어야 합니다.');
 const actorRoles=roles(s,actor);if(!actorRoles.has('developer')&&!actorRoles.has('grant')&&!actorRoles.has('admin'))throw Error('grant 권한이 필요합니다.');
 if(!PERMISSIONS.includes(permission))throw Error('알 수 없는 권한입니다.');
 if(permission==='developer'&&!actorRoles.has('developer'))throw Error('developer 권한은 developer만 변경할 수 있습니다.');
 if(!actorRoles.has('developer')&&!actorRoles.has('admin')&&!actorRoles.has(permission))throw Error('자신이 보유한 권한만 부여하거나 회수할 수 있습니다.');
 s.users[target]=s.users[target]||{permissions:[],groups:[],createdAt:new Date().toISOString(),flags:[],contributed:false};let a=s.users[target].permissions;
 s.users[target].permissions=enabled?[...new Set([...a,permission])]:a.filter(x=>x!==permission);
 log(s,actor,target,enabled?'grant':'revoke',permission);return s;
}
function setRules(s,actor,doc,action,rules,namespace=false){s=normalize(s);if(!has(s,actor,'nsacl')&&!has(s,actor,'admin')&&!has(s,actor,'developer'))throw Error('nsacl 권한이 필요합니다.');
 if(!ACTIONS.includes(action))throw Error('지원하지 않는 ACL 작업입니다.');
 let clean=rules.map(r=>({subject:String(r.subject),effect:r.effect==='deny'?'deny':'allow'}));
 if(clean.some(r=>!['any','member','contributor','member_signup_15days_ago','mobile_verified_member','auto_verified_member'].includes(r.subject)&&!r.subject.startsWith('user:')&&!r.subject.startsWith('group:')&&!r.subject.startsWith('perm:')))throw Error('지원하지 않는 ACL 조건입니다.');
 if(namespace){s.nsRules[doc]=s.nsRules[doc]||{};s.nsRules[doc][action]=clean}else{s.docRules[doc]=s.docRules[doc]||{};s.docRules[doc][action]=clean}
 log(s,actor,doc,'acl',action+': '+JSON.stringify(clean));return s;
}
function group(s,actor,name,operation,data){s=normalize(s);if(!has(s,actor,'aclgroup'))throw Error('aclgroup 권한이 필요합니다.');
 if(operation==='delete')delete s.groups[name];else if(operation==='save'){const requested=[...new Set((data.permissions||[]).filter(p=>PERMISSIONS.includes(p)))];if(requested.length&&!has(s,actor,'grant'))throw Error('그룹 권한 부여에는 grant 권한이 필요합니다.');if(requested.some(p=>p==='developer'&&!has(s,actor,'developer')))throw Error('developer 그룹 권한은 developer만 설정할 수 있습니다.');if(requested.some(p=>!has(s,actor,'developer')&&!has(s,actor,'admin')&&!roles(s,actor).has(p)))throw Error('자신이 보유한 권한만 그룹에 부여할 수 있습니다.');s.groups[name]={members:[...new Set(data.members||[])],permissions:requested}}
 log(s,actor,name,'aclgroup',operation);return s;
}
window.SeedACL={PERMISSIONS,ACTIONS,fresh,normalize,roles,has,can,grant,setRules,group};
})();