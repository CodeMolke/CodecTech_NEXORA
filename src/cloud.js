import {initializeApp} from 'firebase/app'
import {getAuth,createUserWithEmailAndPassword,signInWithEmailAndPassword,signOut,deleteUser} from 'firebase/auth'
import {getFirestore,collection,doc,getDoc,getDocs,setDoc,updateDoc,runTransaction,onSnapshot,query,where,orderBy,limitToLast,serverTimestamp,deleteField} from 'firebase/firestore'
import config from './firebase-config.json' with {type:'json'}

const app=initializeApp(config), auth=getAuth(app), db=getFirestore(app)
const profile=id=>doc(db,'profiles',id), room=id=>doc(db,'rooms',id)
const messages=id=>collection(room(id),'messages')
const rooms=id=>query(collection(db,'rooms'),where('ids','array-contains',id))
const iso=t=>t?.toDate?.().toISOString()
const people=new Map(), lists=new Map(), history=new Map()
let roomSnapshot
const person=id=>people.get(id)||{id,name:'Unknown',username:'unknown'}
function remember(s){
 const {seen,...data}=s.data()
 const user={...data,id:s.id,online:Date.now()-seen?.toMillis()<95000,lastSeen:iso(seen)}
 people.set(s.id,user)
 return user
}
function makeMessage(chatId,s){
 const d=s.data({serverTimestamps:'estimate'})
 const original=history.get(chatId)?.get(d.replyTo)
 return {...d,id:s.id,chatId,sender:person(d.senderId),createdAt:iso(d.created),editedAt:iso(d.edited),
 reply:original?{sender:person(original.senderId).name,text:original.deleted?'Deleted message':original.text}:null}
}
function makeChat(s){
 const d=s.data(), members=d.ids.filter(id=>typeof id==='string').map(person)
 const id=auth.currentUser.uid,other=members.find(u=>u.id!==id)
 const rows=lists.get(s.id)||[]
 return {...d,id:s.id,members,name:d.type==='direct'?other?.name||'Direct':d.name,
 lastMessage:rows.at(-1),unread:rows.filter(m=>m.senderId!==id&&m.createdAt>(d.readBy[id]||'')).length}
}
async function register(b){
 const username=b.username.trim().toLowerCase()
 if(!/^[a-z0-9_]{3,30}$/.test(username))throw Error('Use 3-30 letters, digits or underscores for your username.')
 const {user}=await createUserWithEmailAndPassword(auth,b.email.trim(),b.password)
 const handle=doc(db,'handles',username)
 try{
  await runTransaction(db,async tx=>{
   if((await tx.get(handle)).exists())throw Error('Username taken')
   tx.set(handle,{owner:user.uid})
   tx.set(profile(user.uid),{username,name:b.name.trim(),bio:'',status:'available',color:'#8473db',seen:serverTimestamp()})
  })
 }catch(e){await deleteUser(user);throw e}
}
export async function cloudApi(path,{method='GET',body:b={}}={}){
 if(path==='/meta')return {database:'Firestore'}
 await auth.authStateReady()
 if(path==='/auth/logout'){await signOut(auth);return {}}
 if(path==='/auth/register')await register(b)
 if(path==='/auth/login')await signInWithEmailAndPassword(auth,b.email.trim(),b.password)
 const id=auth.currentUser?.uid
 if(!id)throw Object.assign(Error('Sign in required'),{status:401})
 const url=new URL(path,'https://localhost'),[,kind,key,sub,arg]=url.pathname.split('/')
 const term=(url.searchParams.get('q')||'').toLowerCase()
 if(kind==='auth'||kind==='me'){
  if(method==='PATCH')await updateDoc(profile(id),b)
  return {user:{...remember(await getDoc(profile(id))),email:auth.currentUser.email}}
 }
 if(kind==='users')return {users:[...people.values()].filter(u=>u.id!==id&&(u.name+' '+u.username).toLowerCase().includes(term))}
 if(kind==='chats'){
  if(!key){
   const all=(roomSnapshot||await getDocs(rooms(id))).docs.map(makeChat)
   if(method==='GET')return {chats:all.sort((a,b)=>(b.lastMessage?.createdAt||'').localeCompare(a.lastMessage?.createdAt||''))}
   const direct=b.type==='direct'
   if(direct){
    const chat=all.find(c=>c.type==='direct'&&c.ids.includes(b.userId))
    if(chat)return {chat}
   }
   const ref=doc(collection(db,'rooms'))
   await setDoc(ref,{type:b.type,ids:[...new Set([id,...(direct?[b.userId]:b.memberIds)])],ownerId:id,name:b.name||'',created:serverTimestamp(),readBy:{},typing:{}})
   return {chat:makeChat(await getDoc(ref))}
  }
  const ref=room(key)
  if(sub==='read'){
   const last=lists.get(key)?.at(-1)
   if(last)await updateDoc(ref,{['readBy.'+id]:last.createdAt})
   return {}
  }
  if(sub==='messages'){
   const rows=(await getDocs(query(messages(key),orderBy('created')))).docs
   history.set(key,new Map(rows.map(s=>[s.id,s.data()])))
   return {messages:rows.map(s=>makeMessage(key,s)).filter(m=>!term||(!m.deleted&&m.text.toLowerCase().includes(term)))}
  }
  if(sub==='members'){
   await runTransaction(db,async tx=>{
    const ids=(await tx.get(ref)).data().ids
    tx.update(ref,{ids:arg?ids.filter(x=>x!==arg):[...new Set([...ids,b.userId])]})
   })
   if(arg)return {}
  }else await updateDoc(ref,{name:b.name})
  return {chat:makeChat(await getDoc(ref))}
 }
 const chatId=b.chatId||[...history].find(([,rows])=>rows.has(key))?.[0]
 const ref=doc(messages(chatId),key||b.clientId)
 if(!key)await setDoc(ref,{text:b.text,senderId:id,created:serverTimestamp(),replyTo:b.replyTo||'',reactions:{}})
 else if(sub==='reactions'){
  const old=(await getDoc(ref)).data().reactions[id]
  await updateDoc(ref,{['reactions.'+id]:old===b.emoji?deleteField():b.emoji})
 }else await updateDoc(ref,{text:b.text||'',deleted:method==='DELETE',edited:serverTimestamp()})
 return {message:makeMessage(chatId,await getDoc(ref))}
}

export function cloudSocket(){
 const handlers={}, watchers=new Map(),id=auth.currentUser.uid
 const fire=(event,data)=>handlers[event]?.(data)
 const failed=()=>fire('disconnect')
 const beat=()=>updateDoc(profile(id),{seen:serverTimestamp()}).catch(failed)
 beat()
 const timer=setInterval(beat,45000)
 const users=onSnapshot(collection(db,'profiles'),snap=>{
  for(const change of snap.docChanges()){
   if(change.type==='removed')people.delete(change.doc.id)
   else fire('profile:changed',remember(change.doc))
  }
  fire('chat:changed')
 },failed)
 const chats=onSnapshot(rooms(id),snap=>{
  roomSnapshot=snap
  for(const change of snap.docChanges()){
   const key=change.doc.id
   if(change.type==='removed'){
    watchers.get(key)?.();watchers.delete(key);lists.delete(key);history.delete(key)
    fire('chat:removed',{chatId:key});continue
   }
   for(const [userId,active] of Object.entries(change.doc.data().typing)){
    if(userId!==id)fire('typing',{chatId:key,userId,active})
   }
   if(watchers.has(key))continue
   const stop=onSnapshot(query(messages(key),orderBy('created'),limitToLast(100)),{includeMetadataChanges:true},rows=>{
    if(rows.metadata.hasPendingWrites)return
    const map=history.get(key)||new Map()
    history.set(key,map)
    rows.docs.forEach(s=>map.set(s.id,s.data()))
    lists.set(key,rows.docs.map(s=>makeMessage(key,s)))
    for(const c of rows.docChanges({includeMetadataChanges:true}))if(c.type!=='removed')fire('message:new',makeMessage(key,c.doc))
    fire('chat:changed')
   },()=>{})
   watchers.set(key,stop)
  }
  fire('chat:changed')
 },failed)
 queueMicrotask(()=>fire('connect'))
 return {
  connected:true,on:(name,fn)=>{handlers[name]=fn},
  emit:(_,d)=>{if(d.chatId)updateDoc(room(d.chatId),{['typing.'+id]:d.active}).catch(()=>{})},
  timeout:()=>({emitWithAck:async(_,body)=>({ok:true,data:(await cloudApi('/messages',{method:'POST',body})).message})}),
  disconnect(){users();chats();roomSnapshot=null;clearInterval(timer);watchers.forEach(stop=>stop());people.clear();lists.clear();history.clear()}
 }
}

export {cloudApi as api, cloudSocket as io}
