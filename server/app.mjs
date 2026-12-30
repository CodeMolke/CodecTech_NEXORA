import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import {parse as parseCookie} from 'cookie';
import {Server} from 'socket.io';
import {randomUUID} from 'node:crypto';
import {createService} from './service.mjs';
import {HttpError,fail} from './validation.mjs';
const COOKIE='nexora_session',TTL=7*24*3600*1000;
const isDuplicate=e=>e?.code===11000;
function errorPayload(e){return {error:e instanceof HttpError?e.message:isDuplicate(e)?'Conflicting record':'Something went wrong. Try again.'}}
export function createApp({store,secret,demo=false,secure=false,origin='',dist=path.resolve('dist'),trustProxy=false,logger=true}){
 if(!secret||secret.length<32)throw Error('JWT secret must be at least 32 characters.');
 const app=express();app.disable('x-powered-by');if(trustProxy)app.set('trust proxy',1);
 const server=http.createServer(app);
 const allowOrigin=(headers)=>{if(!headers.origin)return true;try{const parsed=new URL(headers.origin);if(origin)return parsed.origin===new URL(origin).origin;return parsed.host===headers.host&&(parsed.protocol==='http:'||parsed.protocol==='https:')}catch{return false}};
 const io=new Server(server,{maxHttpBufferSize:24*1024,allowRequest:(req,cb)=>cb(null,allowOrigin(req.headers)),serveClient:false});
 const online=new Map();
 const service=createService(store,{emit:(uid,event,data)=>io.to('user:'+uid).emit(event,data),isOnline:uid=>!!online.get(uid)?.size});
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'",'data:'],connectSrc:["'self'",...(secure?[]:['ws:','http:'])],upgradeInsecureRequests:secure?[]:null}},crossOriginEmbedderPolicy:false}));
 app.use(express.json({limit:'32kb'}));
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!allowOrigin(req.headers))return res.status(403).json({error:'Request origin not allowed'});next()});
 app.use('/api',rateLimit({windowMs:60_000,limit:240,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many requests. Try again in a minute.'}}));
 const authRate=rateLimit({windowMs:15*60_000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many sign-in attempts. Please wait.'}});
 const messageRate=rateLimit({windowMs:60_000,limit:90,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many message requests. Slow down.'}});
 const cookieOptions={httpOnly:true,sameSite:'strict',secure,path:'/'};
 const tokenFor=(uid,sid)=>jwt.sign({sub:uid},secret,{algorithm:'HS256',jwtid:sid,expiresIn:TTL/1000,issuer:'nexora',audience:'nexora-app'});
 async function identity(headers){
 const token=parseCookie(headers.cookie||'')[COOKIE];if(!token)fail(401,'Sign in required');
 let claims;try{claims=jwt.verify(token,secret,{algorithms:['HS256'],issuer:'nexora',audience:'nexora-app'})}catch{fail(401,'Session expired. Sign in again.')}
 const session=await store.one('sessions',{id:claims.jti,userId:claims.sub,expiresAt:{$gt:Date.now()}});
 if(!session)fail(401,'Session expired. Sign in again.');
 const user=await store.one('users',{id:claims.sub});if(!user)fail(401,'Account unavailable');return {uid:user.id,sid:session.id,user};
 }
 const auth=async(req,res,next)=>{req.identity=await identity(req.headers);next()};
 async function startSession(res,u){const sid=randomUUID(),expiresAt=Date.now()+TTL;await store.insert('sessions',{id:sid,userId:u.id,expiresAt,expiresDate:new Date(expiresAt)});res.cookie(COOKIE,tokenFor(u.id,sid),{...cookieOptions,maxAge:TTL});return service.ownUser(u)}
 app.get('/api/health',(req,res)=>res.json({ok:true,database:store.mode}));
 app.get('/api/meta',(req,res)=>res.json({demo,database:store.mode}));
 app.post('/api/auth/register',authRate,async(req,res)=>res.status(201).json({user:await startSession(res,await service.register(req.body))}));
 app.post('/api/auth/login',authRate,async(req,res)=>res.json({user:await startSession(res,await service.login(req.body))}));
 app.post('/api/auth/logout',async(req,res)=>{try{const id=await identity(req.headers);await store.remove('sessions',{id:id.sid,userId:id.uid});io.in('session:'+id.sid).disconnectSockets(true)}catch(e){if(!(e instanceof HttpError))throw e}res.clearCookie(COOKIE,cookieOptions);res.json({ok:true})});
 app.get('/api/me',auth,(req,res)=>res.json({user:service.ownUser(req.identity.user)}));
 app.patch('/api/me',auth,async(req,res)=>res.json({user:await service.profile(req.identity.uid,req.body)}));
 app.get('/api/users',auth,async(req,res)=>res.json({users:await service.searchUsers(req.identity.uid,req.query.q)}));
 app.get('/api/chats',auth,async(req,res)=>res.json({chats:await service.chats(req.identity.uid)}));
 app.post('/api/chats',auth,async(req,res)=>res.status(201).json({chat:await service.createChat(req.identity.uid,req.body)}));
 app.patch('/api/chats/:id',auth,async(req,res)=>res.json({chat:await service.renameGroup(req.identity.uid,req.params.id,req.body)}));
 app.post('/api/chats/:id/members',auth,async(req,res)=>res.json({chat:await service.addMember(req.identity.uid,req.params.id,req.body)}));
 app.delete('/api/chats/:id/members/:userId',auth,async(req,res)=>res.json(await service.removeMember(req.identity.uid,req.params.id,req.params.userId)));
 app.get('/api/chats/:id/messages',auth,async(req,res)=>res.json(await service.messages(req.identity.uid,req.params.id,{before:req.query.before,q:req.query.q})));
 app.post('/api/chats/:id/read',auth,async(req,res)=>res.json(await service.read(req.identity.uid,req.params.id)));
 app.post('/api/messages',auth,messageRate,async(req,res)=>res.status(201).json({message:await service.send(req.identity.uid,req.body)}));
 app.patch('/api/messages/:id',auth,messageRate,async(req,res)=>res.json({message:await service.edit(req.identity.uid,req.params.id,req.body)}));
 app.delete('/api/messages/:id',auth,messageRate,async(req,res)=>res.json({message:await service.erase(req.identity.uid,req.params.id)}));
 app.post('/api/messages/:id/reactions',auth,messageRate,async(req,res)=>res.json({message:await service.react(req.identity.uid,req.params.id,req.body)}));
 app.use('/api',(req,res)=>res.status(404).json({error:'Endpoint not found'}));
 if(fs.existsSync(dist)){app.use(express.static(dist,{index:false,maxAge:'1h',dotfiles:'deny'}));app.get(/.*/,(_,res)=>res.sendFile(path.join(dist,'index.html')))}
 else app.get('/',(_,res)=>res.status(503).send('Build frontend with npm run build or use npm run dev.'));
 app.use((err,req,res,next)=>{if(res.headersSent)return next(err);const status=err instanceof HttpError?err.status:err.type==='entity.too.large'?413:err instanceof SyntaxError&&'body' in err?400:isDuplicate(err)?409:500;if(status===500&&logger)console.error('[API]',err.message);res.status(status).json(status===413?{error:'Request too large'}:status===400&&!(err instanceof HttpError)?{error:'Invalid JSON'}:errorPayload(err))});
 io.use(async(socket,next)=>{try{socket.data.identity=await identity(socket.handshake.headers);next()}catch(e){next(new Error(e instanceof HttpError?e.message:'Authentication failed'))}});
 io.on('connection',socket=>{
 const {uid,sid}=socket.data.identity;
 socket.join('user:'+uid);socket.join('session:'+sid);
 const set=online.get(uid)||new Set();const first=set.size===0;set.add(socket.id);online.set(uid,set);if(first)io.emit('presence',{userId:uid,online:true,lastSeen:null});
 let windowStart=Date.now(),events=0,typingStart=0;
 const protectedEvent=(handler,kind)=>async(payload,ack)=>{
 const respond=typeof ack==='function'?ack:()=>{};
 try{
 if(Date.now()-windowStart>60_000){events=0;windowStart=Date.now()}
 if(++events>180)fail(429,'Too many realtime events');
 if(kind==='typing'&&Date.now()-typingStart<120)return respond({ok:true});
 if(kind==='typing')typingStart=Date.now();
 if(!await store.one('sessions',{id:sid,userId:uid,expiresAt:{$gt:Date.now()}})){socket.disconnect(true);return respond({ok:false,error:'Session expired'})}
 const result=await handler(uid,payload);respond({ok:true,data:result});
 }catch(e){respond({ok:false,...errorPayload(e)})}
 };
 socket.on('message:send',protectedEvent(service.send,'message'));
 socket.on('typing',protectedEvent(service.typing,'typing'));
 socket.on('disconnect',async()=>{const s=online.get(uid);s?.delete(socket.id);if(s?.size===0){online.delete(uid);const lastSeen=new Date().toISOString();try{await store.update('users',{id:uid},{$set:{lastSeen}})}catch{}if(!online.has(uid))io.emit('presence',{userId:uid,online:false,lastSeen})}});
 });
 return {app,server,io,service,async close(){await new Promise(resolve=>io.close(resolve));await store.close()}};
}
