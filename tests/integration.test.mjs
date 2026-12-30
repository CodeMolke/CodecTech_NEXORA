import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {io as clientIO} from 'socket.io-client';
import {MongoClient} from 'mongodb';
import {createLocalStore,createMongoStore} from '../server/store.mjs';
import {createApp} from '../server/app.mjs';
import {escapeRegex} from '../server/validation.mjs';

test('regex escapes user-provided search patterns',()=>{const s='a.b[c]$^*';assert.equal(new RegExp(escapeRegex(s)).test(s),true);assert.equal(new RegExp(escapeRegex(s)).test('abc'),false)});
test('persistent local store survives reopening',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nx-store-'));const file=path.join(dir,'store.json');try{let db=await createLocalStore(file);await db.insert('users',{id:'test',email:'test@test.invalid',username:'test',name:'Example'});await db.update('users',{id:'test'},{$set:{bio:'Persistent'}});await db.close();db=await createLocalStore(file);assert.equal((await db.one('users',{id:'test'})).bio,'Persistent');await db.close()}finally{await fs.rm(dir,{recursive:true,force:true})}
});
async function suite(t,store){
 const secret=randomBytes(48).toString('hex');const app=createApp({store,secret,dist:'/does-not-exist',logger:false});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const clients=[];
 const call=async(path,{method='GET',body,cookie,origin}={})=>{const r=await fetch(base+'/api'+path,{method,headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return{status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const register=async(name)=>call('/auth/register',{method:'POST',body:{name,username:name.toLowerCase(),email:name.toLowerCase()+'@test.invalid',password:'TestPassword123!'}});
 const wait=(sock,event,filter=()=>true)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{sock.off(event,fn);reject(Error('Timed out '+event))},5000);function fn(x){if(!filter(x))return;clearTimeout(timeout);sock.off(event,fn);resolve(x)}sock.on(event,fn)});
 const connect=async cookie=>{const s=clientIO(base,{transports:['websocket'],extraHeaders:{Cookie:cookie},forceNew:true,autoConnect:false,reconnection:false});clients.push(s);const ready=wait(s,'connect');s.connect();await ready;return s};
 let a,b,c,sa,sb,sc,dm,group,m;
 try{
 await t.test('registration, duplicate identity, login, protected routes and public user shape',async()=>{
 a=await register('Aria');b=await register('Blake');c=await register('Casey');assert.equal(a.status,201);assert.equal(b.status,201);assert.equal(c.status,201);assert.ok(a.cookie);assert.equal(a.data.user.passwordHash,undefined);assert.equal((await register('Aria')).status,409);
 assert.equal((await call('/me')).status,401);
 assert.equal((await call('/auth/login',{method:'POST',body:{email:'aria@test.invalid',password:'wrong'}})).status,401);
 const login=await call('/auth/login',{method:'POST',body:{email:'aria@test.invalid',password:'TestPassword123!'}});assert.equal(login.status,200);
 assert.equal((await call('/me',{cookie:a.cookie})).data.user.username,'aria');
 const users=await call('/users?q=blake',{cookie:a.cookie});assert.equal(users.data.users[0].name,'Blake');assert.equal(users.data.users[0].email,undefined);
 assert.equal((await call('/me',{cookie:a.cookie,method:'PATCH',origin:'https://evil.invalid',body:{name:'X',bio:'',status:'available'}})).status,403);
 const stored=await store.one('users',{email:'aria@test.invalid'});assert.notEqual(stored.passwordHash,'TestPassword123!');assert.match(stored.passwordHash,/^\$2/);
 });
 await t.test('direct chat deduplication and non-member authorization',async()=>{
 const r=await call('/chats',{cookie:a.cookie,method:'POST',body:{type:'direct',userId:b.data.user.id}});assert.equal(r.status,201);dm=r.data.chat;
 const reverse=await call('/chats',{cookie:b.cookie,method:'POST',body:{type:'direct',userId:a.data.user.id}});assert.equal(reverse.data.chat.id,dm.id);
 assert.equal((await call('/chats/'+dm.id+'/messages',{cookie:c.cookie})).status,404);
 assert.equal((await call('/messages',{cookie:c.cookie,method:'POST',body:{chatId:dm.id,clientId:randomUUID(),text:'Forbidden'}})).status,404);
 });
 await t.test('authenticated sockets, real-time delivery, idempotent retry, unread and read receipts',async()=>{
 sa=await connect(a.cookie);sb=await connect(b.cookie);sc=await connect(c.cookie);
 let leaked=false;sc.on('message:new',()=>leaked=true);
 const incoming=wait(sb,'message:new',v=>v.chatId===dm.id);
 const payload={chatId:dm.id,clientId:randomUUID(),text:'Real-time hello'};
 const ack=await sa.timeout(4000).emitWithAck('message:send',payload);assert.equal(ack.ok,true);m=ack.data;assert.equal((await incoming).id,m.id);
 const duplicate=await call('/messages',{cookie:a.cookie,method:'POST',body:payload});assert.equal(duplicate.data.message.id,m.id);assert.equal((await store.find('messages',{chatId:dm.id})).length,1);
 const denial=await sc.timeout(4000).emitWithAck('message:send',{...payload,clientId:randomUUID()});assert.equal(denial.ok,false);assert.equal(leaked,false);
 const out=await call('/chats',{cookie:b.cookie});assert.equal(out.data.chats.find(x=>x.id===dm.id).unread,1);
 const readEvent=wait(sa,'chat:read',v=>v.userId===b.data.user.id);await call('/chats/'+dm.id+'/read',{cookie:b.cookie,method:'POST'});assert.equal((await readEvent).chatId,dm.id);
 const chats=await call('/chats',{cookie:b.cookie});assert.equal(chats.data.chats.find(x=>x.id===dm.id).unread,0);
 });
 await t.test('typing, replies, search, edit/delete and reaction authorization',async()=>{
 const writing=wait(sb,'typing',v=>v.active);assert.equal((await sa.timeout(4000).emitWithAck('typing',{chatId:dm.id,active:true})).ok,true);assert.equal((await writing).userId,a.data.user.id);
 assert.equal((await call('/messages/'+m.id,{cookie:b.cookie,method:'PATCH',body:{text:'No'}})).status,403);
 const edit=wait(sb,'message:update',v=>v.id===m.id);assert.equal((await call('/messages/'+m.id,{cookie:a.cookie,method:'PATCH',body:{text:'Edited hello'}})).status,200);assert.equal((await edit).text,'Edited hello');
 assert.equal((await call('/messages/'+m.id+'/reactions',{cookie:c.cookie,method:'POST',body:{emoji:'🔥'}})).status,404);
 assert.equal((await call('/messages/'+m.id+'/reactions',{cookie:b.cookie,method:'POST',body:{emoji:'🔥'}})).data.message.reactions[b.data.user.id],'🔥');
 const reply=await call('/messages',{cookie:b.cookie,method:'POST',body:{chatId:dm.id,clientId:randomUUID(),text:'Replying',replyTo:m.id}});assert.equal(reply.data.message.reply.text,'Edited hello');
 const results=await call('/chats/'+dm.id+'/messages?q=Edited',{cookie:b.cookie});assert.equal(results.data.messages.length,1);
 const deleted=await call('/messages/'+m.id,{cookie:a.cookie,method:'DELETE'});assert.equal(deleted.data.message.deleted,true);assert.equal(deleted.data.message.text,'');
 });
 await t.test('group creation, owner-only management, membership and removal',async()=>{
 const r=await call('/chats',{cookie:a.cookie,method:'POST',body:{type:'group',name:'Studio',memberIds:[b.data.user.id]}});assert.equal(r.status,201);group=r.data.chat;
 assert.equal((await call('/chats/'+group.id+'/members',{cookie:b.cookie,method:'POST',body:{userId:c.data.user.id}})).status,403);
 assert.equal((await call('/chats/'+group.id+'/members',{cookie:a.cookie,method:'POST',body:{userId:c.data.user.id}})).data.chat.members.length,3);
 assert.equal((await call('/chats/'+group.id,{cookie:a.cookie,method:'PATCH',body:{name:'Team Studio'}})).data.chat.name,'Team Studio');
 const removal=wait(sc,'chat:removed',v=>v.chatId===group.id);assert.equal((await call('/chats/'+group.id+'/members/'+c.data.user.id,{cookie:a.cookie,method:'DELETE'})).status,200);await removal;
 assert.equal((await call('/chats/'+group.id+'/messages',{cookie:c.cookie})).status,404);
 assert.equal((await call('/chats/'+group.id+'/members/'+a.data.user.id,{cookie:a.cookie,method:'DELETE'})).status,400);
 });
 await t.test('message pagination and input validation',async()=>{
 for(let i=0;i<54;i++)await app.service.send(a.data.user.id,{chatId:group.id,clientId:randomUUID(),text:'Message '+i});
 const p1=await call('/chats/'+group.id+'/messages',{cookie:b.cookie});assert.equal(p1.data.messages.length,50);assert.ok(p1.data.nextCursor);
 const p2=await call('/chats/'+group.id+'/messages?before='+p1.data.nextCursor,{cookie:b.cookie});assert.equal(p2.data.messages.length,4);
 assert.equal(new Set([...p1.data.messages,...p2.data.messages].map(x=>x.id)).size,54);
 assert.equal((await call('/messages',{cookie:a.cookie,method:'POST',body:{chatId:dm.id,clientId:randomUUID(),text:'   '}})).status,400);
 assert.equal((await call('/messages',{cookie:a.cookie,method:'POST',body:{chatId:dm.id,clientId:randomUUID(),text:'a'.repeat(4001)}})).status,400);
 });
 await t.test('logout revokes server-side session and disconnects its sockets',async()=>{
 const disconnected=wait(sa,'disconnect');const r=await call('/auth/logout',{cookie:a.cookie,method:'POST'});assert.equal(r.status,200);await disconnected;assert.equal((await call('/me',{cookie:a.cookie})).status,401);
 });
 }finally{clients.forEach(s=>s.close());await app.close()}
}
test('Local full-stack API and socket integration',async t=>suite(t,await createLocalStore(null)));
if(process.env.NEXORA_TEST_MONGODB_URI)test('MongoDB full-stack API and socket integration',async t=>{
 const uri=process.env.NEXORA_TEST_MONGODB_URI,db='nexora_test_'+randomUUID().replaceAll('-','');
 try{await suite(t,await createMongoStore(uri,db))}finally{const client=new MongoClient(uri);await client.connect();await client.db(db).dropDatabase();await client.close()}
});
