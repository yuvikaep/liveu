import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('./public/studio.js',import.meta.url),'utf8');
const decoders={},created=[],requests=[],accepted=[];let time=0;
class Decoder {
  constructor(callbacks){this.callbacks=callbacks;this.state='unconfigured';this.decodeQueueSize=0;created.push(this)}
  configure(){this.state='configured'}
  decode(){if(this.fail)throw Error('decode failed')}
  close(){this.state='closed'}
}
const context=vm.createContext({decoders,window:{VideoDecoder:Decoder},VideoDecoder:Decoder,EncodedVideoChunk:class{constructor(v){Object.assign(this,v)}},Uint8Array,performance:{now:()=>time},act:(...v)=>requests.push(v),acceptFrame:(...v)=>accepted.push(v)});
vm.runInContext(source.slice(source.indexOf('const decoderRetryAt ='),source.indexOf('function connect()')),context);
const packet=type=>context.packet(new Uint8Array([3,type,0,0,0,1,0x65]).buffer);
packet(1);const first=created[0];first.fail=true;packet(2);
assert.equal(first.state,'closed');assert.equal(decoders[3],undefined);assert.equal(requests.length,1);
packet(1);const second=created[1];first.callbacks.error();assert.equal(decoders[3],second,'Old callback must not delete replacement');
let closed=false;first.callbacks.output({close(){closed=true}});assert(closed);assert.equal(accepted.length,0);
second.callbacks.output({});assert.equal(accepted.length,1);
time=600;second.decodeQueueSize=9;packet(2);assert.equal(second.state,'closed');assert.equal(decoders[3],undefined);assert.equal(requests.length,2);
packet(2);assert.equal(requests.length,2,'Keyframe requests must be bounded');
time=1200;packet(2);assert.equal(requests.length,3);
packet(1);assert.equal(decoders[3].state,'configured');
console.log('Decode error cleanup, stale callback isolation, bounded key requests and recovery passed');
