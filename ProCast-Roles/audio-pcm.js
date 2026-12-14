// Native low-bandwidth audio: signed 16-bit mono PCM at 16 kHz (kind 7).
// Expand only at the studio boundary; existing mixing stays at 48 kHz (kind 3).
export function expandPCM16(packet) {
  if (packet[0] !== 7 || packet.length < 3 || packet.length % 2 !== 1 || packet.length > 5461)
    throw Error('Invalid 16 kHz audio');
  const samples=(packet.length-1)/2,out=Buffer.alloc(1+samples*6);out[0]=3;
  for(let i=0;i<samples;i++) {
    const a=packet.readInt16LE(1+i*2),b=packet.readInt16LE(1+Math.min(i+1,samples-1)*2);
    for(let j=0;j<3;j++)out.writeInt16LE(Math.round(a+(b-a)*j/3),1+(i*3+j)*2);
  }
  return out;
}
