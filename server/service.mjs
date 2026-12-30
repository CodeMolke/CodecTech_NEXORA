import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {fail,parse,schemas,uuid,escapeRegex} from './validation.mjs';
const now=()=>new Date().toISOString();
const EPOCH='1970-01-01T00:00:00.000Z';
const palette=['#785ae8','#2d9baf','#d67e4b','#b65489','#477bd2','#4a9c71','#9667cd','#cc6b67'];
const colorFor=s=>palette[[...s].reduce((a,c)=>a+c.charCodeAt(0),0)%palette.length];
export function createService(store,{emit=()=>{},isOnline=()=>false}={}){
 const publicUser=u=>u?{id:u.id,name:u.name,username:u.username,bio:u.bio||'',status:u.status||'available',color:u.color,online:isOnline(u.id),lastSeen:u.lastSeen||null}:null;
 const ownUser=u=>({...publicUser(u),email:u.email});
 const user=async id=>{const u=await store.one('users',{id});if(!u)fail(404,'User not found');return u};
 const memberChat=async(id,uid)=>{uuid(id);const chat=await store.one('chats',{id,members:uid});if(!chat)fail(404,'Conversation not found');return chat};
 const ownerChat=async(id,uid)=>{const c=await memberChat(id,uid);if(c.type!=='group'||c.ownerId!==uid)fail(403,'Only the group owner can manage members');return c};
 const notify=(ids,event,data)=>{for(const id of new Set(ids))emit(id,event,data)};
 const changed=c=>notify(c.members,'chat:changed',{chatId:c.id});
 async function register(data){const d=parse(schemas.register,data);const id=randomUUID(),u={id,name:d.name,username:d.username,email:d.email,passwordHash:await bcrypt.hash(d.password,12),bio:'',status:'available',color:colorFor(id),createdAt:now(),lastSeen:null};
 try{return await store.insert('users',u)}catch(e){if(e.code===11000)fail(409,'Email or username already registered');throw e}}
 async function login(data){const d=parse(schemas.login,data);const u=await store.one('users',{email:d.email});
 // Perform comparable work for an unknown account to reduce account timing disclosure.
 const valid=await bcrypt.compare(d.password,u?.passwordHash||'$2b$12$38e/Cy5UUdE0StF/YhmYAeO278/t4EeLQJST14xFYa4kMmq2kznPu');
 if(!u||!valid)fail(401,'Invalid email or password');return u}
 async function profile(uid,data){const d=parse(schemas.profile,data),u=await store.update('users',{id:uid},{$set:d});const chats=await store.find('chats',{members:uid});const ids=chats.flatMap(c=>c.members);notify(ids,'profile:changed',publicUser(u));return ownUser(u)}
 async function searchUsers(uid,query=''){const q=String(query).trim().slice(0,80);const filter={id:{$ne:uid}};
 if(q)filter.$or=[{name:{$regex:escapeRegex(q),$options:'i'}},{username:{$regex:escapeRegex(q),$options:'i'}}];
 return (await store.find('users',filter,{sort:{name:1},limit:30})).map(publicUser)}
 async function messageDTO(m){if(!m)return null;const author=await store.one('users',{id:m.senderId});let reply=null;if(m.replyTo){const r=await store.one('messages',{id:m.replyTo,chatId:m.chatId});if(r){const a=await store.one('users',{id:r.senderId});reply={id:r.id,text:r.deleted?'Message deleted':r.text.slice(0,160),sender:a?.name||'Unknown'}}}return {id:m.id,chatId:m.chatId,clientId:m.clientId,senderId:m.senderId,sender:publicUser(author),text:m.deleted?'':m.text,createdAt:m.createdAt,editedAt:m.editedAt||null,deleted:!!m.deleted,replyTo:m.replyTo||null,reply,reactions:m.deleted?{}:m.reactions||{}}}
 async function chatDTO(c,uid){const members=await store.find('users',{id:{$in:c.members}});const last=await store.find('messages',{chatId:c.id},{sort:{createdAt:-1,id:-1},limit:1});const unread=await store.count('messages',{chatId:c.id,senderId:{$ne:uid},deleted:{$ne:true},createdAt:{$gt:c.readBy?.[uid]||EPOCH}});const other=members.find(u=>u.id!==uid);return{id:c.id,type:c.type,name:c.type==='direct'?(other?.name||'Conversation'):c.name,ownerId:c.ownerId||null,members:members.map(publicUser),readBy:c.readBy||{},createdAt:c.createdAt,lastActivityAt:c.lastActivityAt,lastMessage:await messageDTO(last[0]),unread}}
 async function chats(uid){const cs=await store.find('chats',{members:uid},{sort:{lastActivityAt:-1},limit:200});return Promise.all(cs.map(c=>chatDTO(c,uid)))}
 async function createChat(uid,raw){const d=parse(schemas.chat,raw);let c;const ts=now();
 if(d.type==='direct'){if(d.userId===uid)fail(400,'Choose another user');await user(d.userId);const dmKey=[uid,d.userId].sort().join(':');c=await store.one('chats',{dmKey});if(!c){const doc={id:randomUUID(),type:'direct',dmKey,members:[uid,d.userId],readBy:{},createdAt:ts,lastActivityAt:ts};try{c=await store.insert('chats',doc)}catch(e){if(e.code!==11000)throw e;c=await store.one('chats',{dmKey})}}}
 else{const ids=[...new Set([uid,...d.memberIds])];if(ids.length<2)fail(400,'Choose at least one other member');for(const id of ids)await user(id);c=await store.insert('chats',{id:randomUUID(),type:'group',name:d.name,ownerId:uid,members:ids,readBy:{},createdAt:ts,lastActivityAt:ts})}
 changed(c);return chatDTO(c,uid)}
 async function renameGroup(uid,chatId,raw){const d=parse(schemas.group,raw);await ownerChat(chatId,uid);const c=await store.update('chats',{id:chatId,ownerId:uid},{$set:{name:d.name}});changed(c);return chatDTO(c,uid)}
 async function addMember(uid,chatId,raw){const d=parse(schemas.member,raw),c=await ownerChat(chatId,uid);await user(d.userId);if(c.members.includes(d.userId))return chatDTO(c,uid);if(c.members.length>=20)fail(400,'Group limit is 20 members');const updated=await store.update('chats',{id:chatId,ownerId:uid},{$addToSet:{members:d.userId}});changed(updated);return chatDTO(updated,uid)}
 async function removeMember(uid,chatId,target){uuid(target);const c=await memberChat(chatId,uid);if(c.type!=='group')fail(400,'Direct conversations cannot be left');if(uid!==target&&c.ownerId!==uid)fail(403,'Only the owner can remove other members');if(target===c.ownerId)fail(400,'The group owner cannot leave or be removed');if(!c.members.includes(target))fail(404,'Member not found');const updated=await store.update('chats',{id:chatId},{$pull:{members:target},$unset:{['readBy.'+target]:1}});changed(updated);notify([target],'chat:removed',{chatId});return {ok:true}}
 async function messages(uid,chatId,{before,q}={}){const c=await memberChat(chatId,uid);const query={chatId:c.id};if(q){query.text={$regex:escapeRegex(String(q).slice(0,100)),$options:'i'};query.deleted={$ne:true}}
 if(before){let decoded;try{decoded=JSON.parse(Buffer.from(String(before),'base64url').toString('utf8'))}catch{fail(400,'Invalid cursor')}if(!decoded?.t||typeof decoded.t!=='string'||Number.isNaN(Date.parse(decoded.t)))fail(400,'Invalid cursor');uuid(decoded.id);query.$or=[{createdAt:{$lt:decoded.t}},{createdAt:decoded.t,id:{$lt:decoded.id}}]}
 const rows=await store.find('messages',query,{sort:{createdAt:-1,id:-1},limit:51});const more=rows.length>50;const page=rows.slice(0,50);const tail=page.at(-1);return {messages:await Promise.all(page.reverse().map(messageDTO)),nextCursor:more&&tail?Buffer.from(JSON.stringify({t:tail.createdAt,id:tail.id})).toString('base64url'):null}}
 async function send(uid,raw){const d=parse(schemas.message,raw),c=await memberChat(d.chatId,uid);const existing=await store.one('messages',{chatId:c.id,senderId:uid,clientId:d.clientId});if(existing)return messageDTO(existing);
 if(d.replyTo&&!await store.one('messages',{id:d.replyTo,chatId:c.id}))fail(400,'Reply target is not in this conversation');
 const ts=now(),m={id:randomUUID(),chatId:c.id,senderId:uid,clientId:d.clientId,text:d.text,createdAt:ts,deleted:false,reactions:{},...(d.replyTo?{replyTo:d.replyTo}:{})};
 let stored;try{stored=await store.insert('messages',m)}catch(e){if(e.code!==11000)throw e;return messageDTO(await store.one('messages',{chatId:c.id,senderId:uid,clientId:d.clientId}))}
 const updated=await store.update('chats',{id:c.id},{$set:{lastActivityAt:ts,['readBy.'+uid]:ts}});const dto=await messageDTO(stored);notify(updated.members,'message:new',dto);changed(updated);return dto}
 async function edit(uid,id,raw){uuid(id);const d=parse(schemas.messageEdit,raw),m=await store.one('messages',{id});if(!m)fail(404,'Message not found');const c=await memberChat(m.chatId,uid);if(m.senderId!==uid)fail(403,'Only the author can edit this message');if(m.deleted)fail(400,'Message deleted');const row=await store.update('messages',{id,senderId:uid,deleted:{$ne:true}},{$set:{text:d.text,editedAt:now()}});if(!row)fail(404,'Message not found');const dto=await messageDTO(row);notify(c.members,'message:update',dto);changed(c);return dto}
 async function erase(uid,id){uuid(id);const m=await store.one('messages',{id});if(!m)fail(404,'Message not found');const c=await memberChat(m.chatId,uid);if(m.senderId!==uid)fail(403,'Only the author can delete this message');const row=await store.update('messages',{id,senderId:uid},{$set:{deleted:true,text:'',reactions:{}}});const dto=await messageDTO(row);notify(c.members,'message:update',dto);changed(c);return dto}
 async function react(uid,id,raw){uuid(id);const d=parse(schemas.reaction,raw),m=await store.one('messages',{id});if(!m)fail(404,'Message not found');const c=await memberChat(m.chatId,uid);if(m.deleted)fail(400,'Message deleted');const key='reactions.'+uid;const update=m.reactions?.[uid]===d.emoji?{$unset:{[key]:1}}:{$set:{[key]:d.emoji}};const row=await store.update('messages',{id,deleted:{$ne:true}},update);if(!row)fail(404,'Message not found');const dto=await messageDTO(row);notify(c.members,'message:update',dto);return dto}
 async function read(uid,chatId){const c=await memberChat(chatId,uid),ts=now();await store.update('chats',{id:c.id,members:uid},{$set:{['readBy.'+uid]:ts}});notify(c.members,'chat:read',{chatId:c.id,userId:uid,readAt:ts});return {readAt:ts}}
 async function typing(uid,raw){const d=parse(schemas.typing,raw),c=await memberChat(d.chatId,uid);notify(c.members.filter(x=>x!==uid),'typing',{chatId:c.id,userId:uid,active:d.active});return {ok:true}}
 return{publicUser,ownUser,register,login,profile,searchUsers,chats,createChat,renameGroup,addMember,removeMember,messages,send,edit,erase,react,read,typing,memberChat};
}
