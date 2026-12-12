// Build-time PWA icon generation (no binary assets in git): draws the H mark
// (silver bars + dark-brown diagonal on obsidian) as PNG 192/512 + maskable.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
const CRC_TABLE = Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;return c>>>0;});
const crc32=(buf)=>{let c=0xFFFFFFFF;for(const b of buf)c=CRC_TABLE[(c^b)&0xFF]^(c>>>8);return (c^0xFFFFFFFF)>>>0;};
const chunk=(type,data)=>{const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const body=Buffer.concat([Buffer.from(type),data]);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(body));return Buffer.concat([len,body,crc]);};
function png(size, maskable){
  const raw=Buffer.alloc(size*(size*4+1));
  const bg=[15,17,20], silver=[199,205,214], brown=[122,79,48];
  const pad=maskable?size*0.14:size*0.06, w=size-2*pad;
  const barW=w*0.16, x1=pad+w*0.20, x2=pad+w*0.64, y1=pad+w*0.18, y2=pad+w*0.82;
  for(let y=0;y<size;y++){const row=y*(size*4+1);raw[row]=0;
    for(let x=0;x<size;x++){let c=bg;
      const inBar=(x>=x1&&x<x1+barW||x>=x2&&x<x2+barW)&&y>=y1&&y<y2;
      // diagonal band from lower-left to upper-right across the bars
      const t=(x-pad)/w, diagY=y2-(y2-y1)*t;
      const inDiag=x>=x1&&x<x2+barW&&Math.abs(y-diagY)<w*0.075;
      if(inBar)c=silver; if(inDiag)c=brown;
      const o=row+1+x*4;raw[o]=c[0];raw[o+1]=c[1];raw[o+2]=c[2];raw[o+3]=255;}}
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr[8]=8;ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",deflateSync(raw,{level:9})),chunk("IEND",Buffer.alloc(0))]);
}
mkdirSync("public/icons",{recursive:true});
writeFileSync("public/icons/icon-192.png",png(192,false));
writeFileSync("public/icons/icon-512.png",png(512,false));
writeFileSync("public/icons/maskable-512.png",png(512,true));
console.log("PWA icons generated: 192, 512, maskable-512");
