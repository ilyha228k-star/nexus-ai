// Original silent PCM fixture, not copyrighted music or a speech recording.
function pcmWave(seconds,{rate=24000,channels=1}={}){
 const frames=Math.round(seconds*rate),align=channels*2,size=frames*align,b=Buffer.alloc(44+size);
 b.write('RIFF',0);b.writeUInt32LE(36+size,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(channels,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*align,28);
 b.writeUInt16LE(align,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(size,40);return b;
}
module.exports={pcmWave};
