import {z} from 'zod';
const id=z.string().uuid();
const text=(max)=>z.string().trim().min(1).max(max);
const password=z.string().min(8).max(72).refine(v=>Buffer.byteLength(v,'utf8')<=72,'Password exceeds 72 bytes');
export const schemas={
 register:z.object({name:text(50),username:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/,'Username: 3–24 letters, numbers or underscores'),email:z.string().trim().toLowerCase().email().max(254),password}).strict(),
 login:z.object({email:z.string().trim().toLowerCase().email().max(254),password:z.string().min(1).max(72)}).strict(),
 profile:z.object({name:text(50),bio:z.string().trim().max(160),status:z.enum(['available','busy','away'])}).strict(),
 chat:z.discriminatedUnion('type',[z.object({type:z.literal('direct'),userId:id}).strict(),z.object({type:z.literal('group'),name:text(60),memberIds:z.array(id).min(1).max(19)}).strict()]),
 group:z.object({name:text(60)}).strict(),
 member:z.object({userId:id}).strict(),
 message:z.object({chatId:id,clientId:id,text:text(4000),replyTo:id.optional()}).strict(),
 messageEdit:z.object({text:text(4000)}).strict(),
 reaction:z.object({emoji:z.enum(['👍','❤️','🔥','😂','🎉','🙌'])}).strict(),
 typing:z.object({chatId:id,active:z.boolean()}).strict()
};
export class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
export const fail=(status,message)=>{throw new HttpError(status,message)};
export function parse(schema,data){const result=schema.safeParse(data);if(!result.success)fail(400,result.error.issues[0]?.message||'Invalid request');return result.data}
export const uuid=v=>parse(id,v);
export const escapeRegex=s=>s.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&');
