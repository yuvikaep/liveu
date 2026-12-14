import { timingSafeEqual } from 'node:crypto';

// A code resolves a publisher invite only. Director approval still gates media.
export function joinCodeHandler(resolve, clock = Date.now) {
  const attempts = new Map();
  let globalWindow = 0, globalCount = 0;
  return (req, res) => {
    if (req.url !== '/api/join') return false;
    const reply = (status, body) => res.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }).end(JSON.stringify(body));
    if (req.method !== 'POST' || req.headers.origin) { reply(403, {error:'Use the ProCast app'}); return true; }
    const now = clock(), ip = req.socket.remoteAddress || 'proxy';
    if (now-globalWindow >= 60000) { globalWindow=now;globalCount=0;attempts.clear(); }
    const count=(attempts.get(ip)||0)+1;
    attempts.set(ip,count);
    if (++globalCount>600 || count>120) {reply(429,{error:'Too many attempts. Try again in a minute.'});return true;}
    let body='';
    req.on('data',chunk=>{body+=chunk;if(body.length>256)req.destroy();});
    req.on('end',()=>{
      try {
        const {code}=JSON.parse(body);
        if(typeof code!=='string'||!/^\d{6}$/.test(code))return reply(400,{error:'Enter a six-digit studio code'});
        const studio=resolve();
        if(!studio || !/^\d{6}$/.test(studio.code) || !timingSafeEqual(Buffer.from(code),Buffer.from(studio.code)))
          return reply(404,{error:'Studio not available. Check the code or ask the director to start the studio.'});
        reply(200,{invite:studio.invite});
      } catch {reply(400,{error:'Invalid request'});}
    });
    return true;
  };
}
