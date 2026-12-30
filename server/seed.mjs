import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
export const demoAccounts=[
 {name:'Alex Morgan',username:'alex',email:'alex@nexora.test',bio:'Building thoughtful products.',status:'available',color:'#785ae8'},
 {name:'Maya Chen',username:'maya',email:'maya@nexora.test',bio:'Design, systems and coffee.',status:'available',color:'#d98473'},
 {name:'Jordan Lee',username:'jordan',email:'jordan@nexora.test',bio:'Full-stack developer.',status:'busy',color:'#2d9baf'},
 {name:'Priya Rao',username:'priya',email:'priya@nexora.test',bio:'Learning one commit at a time.',status:'away',color:'#b65489'},
 {name:'Noah Wilson',username:'noah',email:'noah@nexora.test',bio:'Exploring realtime systems.',status:'available',color:'#477bd2'}
];
export const DEMO_PASSWORD='NexoraDemo2026!';
export async function seedDemo(store){
 if(await store.count('users')>0)return;
 const hashes=await bcrypt.hash(DEMO_PASSWORD,12),users=[];
 for(const a of demoAccounts){users.push(await store.insert('users',{...a,id:randomUUID(),passwordHash:hashes,createdAt:new Date().toISOString(),lastSeen:null}))}
 const [alex,maya,jordan,priya,noah]=users;
 const base=Date.now()-3600000;
 async function make(type,name,members,entries,unread=false){
 const chat={id:randomUUID(),type,members:members.map(u=>u.id),readBy:{},createdAt:new Date(base).toISOString(),lastActivityAt:new Date(base).toISOString(),...(type==='direct'?{dmKey:members.map(u=>u.id).sort().join(':')}:{ownerId:alex.id,name})};
 await store.insert('chats',chat);
 let i=0,last=chat.createdAt;for(const [sender,text]of entries){last=new Date(base+(++i)*65000+(type==='group'?600000:0)).toISOString();await store.insert('messages',{id:randomUUID(),clientId:randomUUID(),chatId:chat.id,senderId:sender.id,text,createdAt:last,deleted:false,reactions:{}})}
 const reads=Object.fromEntries(members.map(u=>[u.id,unread&&u.id===alex.id?chat.createdAt:last]));await store.update('chats',{id:chat.id},{$set:{lastActivityAt:last,readBy:reads}});
 }
 await make('group','Product Studio',[alex,maya,jordan,priya],[[maya,'Morning team! The new workspace is looking great.'],[jordan,'Socket connection is stable. Message history is now persistent across sessions.'],[alex,'Nice! I’ll review the responsive layouts and test the group flow.'],[priya,'I’m checking the empty states and accessibility.'],[maya,'Let’s sync after the review. I have two ideas for the onboarding.']],true);
 await make('direct','',[alex,maya],[[maya,'Hey Alex! Did you get a chance to look at the latest designs?'],[alex,'Yes, the new direction looks amazing. I especially like the typography.'],[maya,'Thanks! I’ll polish the spacing before sending the final version.'],[alex,'Sounds good. Let’s ship it!']],false);
 await make('direct','',[alex,jordan],[[jordan,'The API is ready for testing.'],[alex,'Great, I’ll test the authentication flow.'],[jordan,'Let me know if you run into anything.']],true);
 await make('direct','',[alex,priya],[[priya,'Just finished the first module!'],[alex,'Awesome progress. Keep it going.']],false);
 await make('direct','',[alex,noah],[[noah,'Want to try a realtime chat demo later?']],true);
}
