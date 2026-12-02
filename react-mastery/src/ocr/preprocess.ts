export function ocrDimensions(width:number,height:number){
  const scale=Math.min(2,2200/Math.max(width,height),Math.sqrt(6_000_000/(width*height)));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}

// Normalize the light background locally, so shadows do not erase faint strokes.
export function normalizeOcrPixels(pixels:Uint8ClampedArray,width:number,height:number){
  const tile=64,columns=Math.ceil(width/tile),rows=Math.ceil(height/tile),background=new Float32Array(columns*rows);
  const histogram=new Uint32Array(columns*rows*256);
  const grey=new Uint8Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=y*width+x,offset=i*4,alpha=pixels[offset+3]/255;
    const value=Math.round((.299*pixels[offset]+.587*pixels[offset+1]+.114*pixels[offset+2])*alpha+255*(1-alpha));
    grey[i]=value;const cell=Math.floor(y/tile)*columns+Math.floor(x/tile);if(alpha>.5)histogram[cell*256+value]++;
  }
  for(let cell=0;cell<background.length;cell++){
    const start=cell*256;let total=0;for(let value=0;value<256;value++)total+=histogram[start+value];
    if(!total){background[cell]=255;continue;}
    let seen=0;for(let value=0;value<256;value++){seen+=histogram[start+value];if(seen>=total*.9){background[cell]=value;break;}}
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const gx=Math.max(0,(x+.5)/tile-.5),gy=Math.max(0,(y+.5)/tile-.5),left=Math.min(columns-1,Math.floor(gx)),top=Math.min(rows-1,Math.floor(gy));
    const right=Math.min(columns-1,left+1),bottom=Math.min(rows-1,top+1),dx=gx-left,dy=gy-top;
    const upper=background[top*columns+left]*(1-dx)+background[top*columns+right]*dx;
    const lower=background[bottom*columns+left]*(1-dx)+background[bottom*columns+right]*dx;
    const level=Math.max(40,upper*(1-dy)+lower*dy),i=y*width+x;
    const value=Math.max(0,Math.min(255,(grey[i]/level*255-24)*255/231));
    pixels[i*4]=pixels[i*4+1]=pixels[i*4+2]=value;pixels[i*4+3]=255;
  }
}
