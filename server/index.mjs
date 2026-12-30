import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createLocalStore,createMongoStore} from './store.mjs';
import {createApp} from './app.mjs';
import {seedDemo} from './seed.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2),demo=args.includes('--demo')||args.includes('--seed'),production=process.env.NODE_ENV==='production';
if(production&&demo)throw Error('Demo mode is disabled in production.');
if(production&&!process.env.MONGODB_URI)throw Error('MONGODB_URI is required in production.');
const dir=path.resolve(process.env.DATA_DIR||path.join(root,'.data'));await fs.mkdir(dir,{recursive:true});
let secret=process.env.JWT_SECRET;if(!secret){if(production)throw Error('JWT_SECRET is required in production.');const file=path.join(dir,'jwt-secret');try{secret=(await fs.readFile(file,'utf8')).trim()}catch(e){if(e.code!=='ENOENT')throw e;secret=randomBytes(48).toString('hex');await fs.writeFile(file,secret,{mode:0o600})}}
const store=await (demo?createLocalStore(path.join(dir,'demo.json')):process.env.MONGODB_URI?createMongoStore(process.env.MONGODB_URI,process.env.MONGODB_DB||'nexora'):createLocalStore(path.join(dir,'nexora.json')));
if(demo)await seedDemo(store);
if(args.includes('--seed')){console.log('Demo data created in '+dir);await store.close();process.exit(0)}
const port=Number(process.env.PORT)||4000,host=process.env.HOST||(production?'0.0.0.0':'127.0.0.1');
const app=createApp({store,secret,demo,secure:production&&process.env.SECURE_COOKIE!=='false',origin:process.env.PUBLIC_ORIGIN||'',dist:path.join(root,'dist'),trustProxy:process.env.TRUST_PROXY==='1'});
app.server.listen(port,host,()=>console.log(`NEXORA · ${store.mode} storage · http://${host}:${port}${demo?' · DEMO':''}`));
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,async()=>{try{await app.close()}finally{process.exit(0)}});
