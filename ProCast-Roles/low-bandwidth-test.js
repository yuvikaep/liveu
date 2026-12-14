import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {expandPCM16} from './audio-pcm.js';
import {Playout} from './playout.js';
const pcm=Buffer.alloc(641);pcm[0]=7;for(let i=0;i<320;i++)pcm.writeInt16LE(i*80-12000,1+i*2);
const expanded=expandPCM16(pcm);assert.equal(expanded.length,1921);assert.equal(expanded[0],3);
for(let i=0;i<320;i++)assert.equal(expanded.readInt16LE(1+i*6),pcm.readInt16LE(1+i*2));
assert.throws(()=>expandPCM16(Buffer.from([7,0])));assert.throws(()=>expandPCM16(Buffer.alloc(6001,7)));
const bytes=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=15','-t','8','-an','-c:v','libx264','-profile:v','baseline','-preset','ultrafast','-tune','zerolatency','-b:v','380k','-maxrate','450k','-bufsize','150k','-x264-params','aud=1:repeat-headers=1:keyint=15:scenecut=0','-f','h264','pipe:1'],{maxBuffer:4000000});
const marker=Buffer.from([0,0,0,1,9]),offsets=[];
for(let p=bytes.indexOf(marker);p>=0;p=bytes.indexOf(marker,p+5))offsets.push(p);
assert.equal(offsets.length,120);
const packets=offsets.map((p,i)=>({stamp:Math.round(i*1000/15),data:Buffer.concat([Buffer.from([i%15===0?1:2]),bytes.subarray(p,offsets[i+1]??bytes.length)])}));
for(let i=0;i<400;i++)packets.push({stamp:i*20,data:pcm});
packets.sort((a,b)=>a.stamp-b.stamp);
let available=0,maxDelay=0,wire=0;
for(const p of packets){const size=p.data.length+100;wire+=size;available=Math.max(available,p.stamp)+size*8/1000;p.arrive=available;maxDelay=Math.max(maxDelay,available-p.stamp);}
let now=0,video=0,audio=0,keyRequests=0,index=0;
const player=new Playout(p=>{if(p[0]===3)audio++;else video++},()=>keyRequests++,()=>now,1000);
for(now=0;now<11000;now+=5){while(index<packets.length&&packets[index].arrive<=now){const p=packets[index++];player.push(p.stamp,p.data[0]===7?expandPCM16(p.data):p.data,false,0)}player.flush()}
assert.equal(video,120);assert.equal(audio,400);assert.equal(player.stats().resets,0);assert(maxDelay<1000);assert(wire*8/8<1000000);
console.log(JSON.stringify({test:'1 Mbps paced synthetic H264 + 16 kHz PCM',video,audio,averageWireKbps:Math.round(wire/1000),maxLinkQueueMs:Math.round(maxDelay),resets:player.stats().resets,keyRequests}));
