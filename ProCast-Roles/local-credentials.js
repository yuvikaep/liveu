import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,randomInt} from 'node:crypto';
export function localCredentials(directory, mode) {
  if(!['rehearsal','youtube-test','live','field'].includes(mode)) throw Error('Invalid local mode');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const file=path.join(directory,mode+'.json');
  if(!fs.existsSync(file)) {
    const value={room:String(randomInt(100000,1000000)),switcher:randomBytes(24).toString('hex'),stats:randomBytes(24).toString('hex')};
    try {fs.writeFileSync(file,JSON.stringify(value),{flag:'wx',mode:0o600});}
    catch(e){if(e.code!=='EEXIST')throw e;}
  }
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!/^\d{6}$/.test(value.room)||!['switcher','stats'].every(k=>/^[a-f0-9]{48}$/.test(value[k]))) throw Error('Invalid saved studio credentials; restore the local credentials file.');
  return value;
}
