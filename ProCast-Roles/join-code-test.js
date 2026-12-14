import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {joinCodeHandler} from './join-code.js';
let now=100000, online=true;
const handler=joinCodeHandler(()=>online?{code:'123456',invite:'https://join.example.org/#'+'a'.repeat(48)}:null,()=>now);
function request(body,method='POST',origin=undefined) {
  const req=new EventEmitter();Object.assign(req,{url:'/api/join',method,headers:{origin},socket:{remoteAddress:'127.0.0.1'},destroy(){this.destroyed=true}});
  const res={writeHead(status,headers){this.status=status;this.headers=headers;return this},end(data){this.body=JSON.parse(data);return this}};
  assert(handler(req,res));req.emit('data',JSON.stringify(body));req.emit('end');return res;
}
assert.equal(request({code:'123456'},'GET').status,403);
assert.equal(request({code:'123456'},'POST','https://evil.example').status,403);
assert.equal(request({code:'x'}).status,400);
assert.equal(request({code:'654321'}).status,404);
const good=request({code:'123456'});assert.equal(good.status,200);assert.match(good.body.invite,/^https:/);assert.equal(good.headers['Cache-Control'],'no-store');
for(let n=0;n<50;n++)assert.equal(request({code:'123456'}).status,200);
online=false;assert.equal(request({code:'123456'}).status,404);online=true;
for(let n=0;n<121;n++)request({code:'111111'});
assert.equal(request({code:'123456'}).status,429);
now+=60001;assert.equal(request({code:'123456'}).status,200);
console.log('Code lookup, offline rejection, 50-player NAT and rate-limit expiry passed');
