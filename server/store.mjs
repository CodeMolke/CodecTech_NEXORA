import fs from 'node:fs/promises';
import path from 'node:path';
import {MongoClient} from 'mongodb';
const collections=['users','sessions','chats','messages'];
const clone=x=>structuredClone(x);
const val=(o,k)=>k.split('.').reduce((a,b)=>a?.[b],o);
function matches(doc,query){
 return Object.entries(query).every(([k,q])=>{
 if(k==='$or')return q.some(x=>matches(doc,x));
 if(k==='$and')return q.every(x=>matches(doc,x));
 const v=val(doc,k);
 if(q&&typeof q==='object'&&!Array.isArray(q))return Object.entries(q).every(([op,x])=>{
 switch(op){case'$in':return Array.isArray(v)?v.some(y=>x.includes(y)):x.includes(v);case'$ne':return v!==x;case'$lt':return v<x;case'$lte':return v<=x;case'$gt':return v>x;case'$gte':return v>=x;case'$regex':return typeof v==='string'&&new RegExp(x,q.$options||'').test(v);case'$options':return true;default:return false}
 });
 return Array.isArray(v)?v.includes(q):v===q;
 });
}
function setPath(obj,key,value){const parts=key.split('.');let o=obj;for(const k of parts.slice(0,-1)){if(!o[k]||typeof o[k]!=='object')o[k]={};o=o[k]}o[parts.at(-1)]=clone(value)}
function unsetPath(obj,key){const p=key.split('.');let o=obj;for(const k of p.slice(0,-1)){if(!o?.[k])return;o=o[k]}delete o[p.at(-1)]}
function patch(doc,update){
 for(const[k,v]of Object.entries(update.$set||{}))setPath(doc,k,v);
 for(const k of Object.keys(update.$unset||{}))unsetPath(doc,k);
 for(const[k,v]of Object.entries(update.$addToSet||{})){let a=val(doc,k)||[];for(const x of v?.$each||[v])if(!a.includes(x))a.push(x);setPath(doc,k,a)}
 for(const[k,v]of Object.entries(update.$pull||{}))setPath(doc,k,(val(doc,k)||[]).filter(x=>x!==v));
}
function unique(name,items,doc){const keys=name==='users'?['id','email','username']:name==='chats'?['id','dmKey']:['id'];const dup=items.some(d=>keys.some(k=>doc[k]!=null&&d[k]===doc[k])||(name==='messages'&&d.chatId===doc.chatId&&d.senderId===doc.senderId&&d.clientId===doc.clientId));if(dup){const e=new Error('Duplicate record');e.code=11000;throw e}}
export async function createLocalStore(file){
 let data=Object.fromEntries(collections.map(k=>[k,[]]));
 if(file){try{const parsed=JSON.parse(await fs.readFile(file,'utf8'));for(const k of collections){if(!Array.isArray(parsed[k]))throw Error('Malformed local data file');data[k]=parsed[k]}}catch(e){if(e.code!=='ENOENT')throw e}await fs.mkdir(path.dirname(file),{recursive:true})}
 let writing=Promise.resolve();
 function persist(){if(!file)return Promise.resolve();const snapshot=JSON.stringify(data,null,2);const run=writing.catch(()=>{}).then(async()=>{const tmp=file+'.tmp';await fs.writeFile(tmp,snapshot,{mode:0o600});await fs.rename(tmp,file)});writing=run;return run}
 return{
 mode:'local',
 async find(name,query={},opt={}){let list=data[name].filter(d=>matches(d,query));if(opt.sort){const rules=Object.entries(opt.sort);list.sort((a,b)=>{for(const [k,dir]of rules){const x=val(a,k),y=val(b,k);if(x<y)return -dir;if(x>y)return dir}return 0})}if(opt.limit)list=list.slice(0,opt.limit);return clone(list)},
 async one(name,query){const d=data[name].find(x=>matches(x,query));return d?clone(d):null},
 async count(name,query={}){return data[name].filter(d=>matches(d,query)).length},
 async insert(name,doc){unique(name,data[name],doc);data[name].push(clone(doc));await persist();return clone(doc)},
 async update(name,query,update){const found=data[name].find(x=>matches(x,query));if(!found)return null;patch(found,update);await persist();return clone(found)},
 async remove(name,query){const index=data[name].findIndex(x=>matches(x,query));if(index<0)return false;data[name].splice(index,1);await persist();return true},
 async close(){await writing}
 };
}
export async function createMongoStore(uri,dbName='nexora'){
 const client=new MongoClient(uri,{serverSelectionTimeoutMS:10000,maxPoolSize:20});
 await client.connect();const db=client.db(dbName);
 try{
 await Promise.all([
 db.collection('users').createIndexes([{key:{id:1},unique:true},{key:{email:1},unique:true},{key:{username:1},unique:true}]),
 db.collection('sessions').createIndexes([{key:{id:1},unique:true},{key:{userId:1}},{key:{expiresDate:1},expireAfterSeconds:0}]),
 db.collection('chats').createIndexes([{key:{id:1},unique:true},{key:{dmKey:1},unique:true,sparse:true},{key:{members:1,lastActivityAt:-1}}]),
 db.collection('messages').createIndexes([{key:{id:1},unique:true},{key:{chatId:1,senderId:1,clientId:1},unique:true},{key:{chatId:1,createdAt:-1,id:-1}}])
 ]);
 }catch(e){await client.close();throw e}
 const clean=d=>{if(!d)return null;const {_id,...obj}=d;return obj};
 return{
 mode:'mongodb',
 async find(name,query={},opt={}){let c=db.collection(name).find(query,{projection:{_id:0}});if(opt.sort)c=c.sort(opt.sort);if(opt.limit)c=c.limit(opt.limit);return c.toArray()},
 async one(name,query){return clean(await db.collection(name).findOne(query))},
 async count(name,query){return db.collection(name).countDocuments(query)},
 async insert(name,doc){await db.collection(name).insertOne(clone(doc));return clone(doc)},
 async update(name,query,update){return clean(await db.collection(name).findOneAndUpdate(query,update,{returnDocument:'after'}))},
 async remove(name,query){return (await db.collection(name).deleteOne(query)).deletedCount===1},
 async close(){await client.close()}
 };
}
