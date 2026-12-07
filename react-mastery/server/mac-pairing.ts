import {createHash,randomBytes} from 'node:crypto';

const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const secret=()=>randomBytes(24).toString('base64url');
const valid=(value:unknown):value is string=>typeof value==='string' && /^[a-zA-Z0-9_-]{32}$/.test(value);

// This service currently has one owner workspace. Pairing is issued only inside its
// authenticated, same-origin POST handler. A session authorizes AI bridge routes only.
export class MacPairing {
  private pending?:{hash:string;expires:number};
  private sessions=new Map<string,{expires:number;stop:AbortController}>();
  issue(now=Date.now()) {
    const code=secret();
    const expires=now+10*60_000;
    this.pending={hash:digest(code),expires};
    return {code,expires};
  }
  redeem(code:unknown,now=Date.now()) {
    if(!valid(code) || !this.pending || this.pending.expires<=now || this.pending.hash!==digest(code))return null;
    for(const [key,session] of this.sessions)if(session.expires<=now){session.stop.abort();this.sessions.delete(key);}
    if(this.sessions.size>=4)throw Object.assign(new Error('Close an existing Mac connector before pairing another.'),{status:409});
    this.pending=undefined;
    const token=secret(),expires=now+8*60*60_000;
    this.sessions.set(digest(token),{expires,stop:new AbortController()});
    return {token,expires};
  }
  session(token:unknown,now=Date.now()) {
    const session=valid(token)?this.sessions.get(digest(token)):undefined;
    return session && session.expires>now ? session : null;
  }
  close(token:unknown) {
    if(!valid(token))return;
    const key=digest(token);
    this.sessions.get(key)?.stop.abort();
    this.sessions.delete(key);
  }
}
