import {visionMaxBytes,visionMaxEdge} from '../shared/ocr.ts';
import type {AiImage} from '../shared/ocr.ts';

// Only re-encoded JPEG bytes are accepted, never URLs or filesystem paths.
export function imageInput(value:unknown):AiImage{
  const invalid=()=>Object.assign(new Error('图片无法读取或尺寸过大，请裁剪后重试。 / Invalid image. Crop it and retry.'),{status:400});
  if(!value||typeof value!=='object')throw invalid();
  const {mimeType,data}=value as Record<string,unknown>;
  if(mimeType!=='image/jpeg'||typeof data!=='string'||!data.length||data.length>4*Math.ceil(visionMaxBytes/3)||data.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw invalid();
  const bytes=Buffer.from(data,'base64');
  if(bytes.toString('base64')!==data||bytes.length>visionMaxBytes||bytes[0]!==255||bytes[1]!==216)throw invalid();
  let offset=2,dimensions=false;
  while(offset+4<=bytes.length){
    if(bytes[offset++]!==255)throw invalid();
    while(bytes[offset]===255)offset++;
    const marker=bytes[offset++];
    if(offset+2>bytes.length)throw invalid();
    if(marker===0xda||marker===0xd9)break;
    const size=bytes.readUInt16BE(offset);
    if(size<2||offset+size>bytes.length)throw invalid();
    if([0xc0,0xc1,0xc2].includes(marker)){
      if(size<8)throw invalid();
      const height=bytes.readUInt16BE(offset+3),width=bytes.readUInt16BE(offset+5);
      if(!width||!height||width>visionMaxEdge||height>visionMaxEdge)throw invalid();
      dimensions=true;
    }
    offset+=size;
  }
  if(!dimensions)throw invalid();
  return {mimeType,data};
}
