export async function api(path,{method='GET',body,signal}={}){
 const res=await fetch('/api'+path,{method,credentials:'same-origin',signal,headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await res.json().catch(()=>({error:'Server response unavailable'}));
 if(!res.ok){const e=new Error(data.error||'Request failed');e.status=res.status;throw e}return data;
}
export const uid=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:r&3|8).toString(16)});
export const mergeMessages=(old,incoming)=>[...new Map([...old,...incoming].map(m=>[m.id,m])).values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
export const clock=t=>t?new Date(t).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):'';
export function shortDate(t){if(!t)return '';const d=new Date(t),n=new Date();return d.toDateString()===n.toDateString()?clock(t):d.toLocaleDateString([],{month:'short',day:'numeric'})}
export function dayLabel(t){const d=new Date(t),n=new Date(),y=new Date(n);y.setDate(n.getDate()-1);return d.toDateString()===n.toDateString()?'Today':d.toDateString()===y.toDateString()?'Yesterday':d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})}
export const initials=name=>(name||'?').trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('');
