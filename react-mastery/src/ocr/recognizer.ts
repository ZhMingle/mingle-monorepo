import {createWorker,OEM,PSM} from 'tesseract.js';
import {normalizeOcrPixels,ocrDimensions} from './preprocess.ts';

const scope=self as unknown as {location:Location;postMessage:(message:unknown)=>void;onmessage:((event:MessageEvent<{image:Blob}>)=>void)|null;close:()=>void};
scope.onmessage=async({data})=>{
  let engine:Awaited<ReturnType<typeof createWorker>>|undefined;
  try{
    const bitmap=await createImageBitmap(data.image);
    let prepared:Blob;
    try{
      if(bitmap.width*bitmap.height>20_000_000)throw Error('Image too large');
      const size=ocrDimensions(bitmap.width,bitmap.height),canvas=new OffscreenCanvas(size.width,size.height),context=canvas.getContext('2d');
      if(!context)throw Error('Image processing unavailable');
      context.fillStyle='#fff';context.fillRect(0,0,size.width,size.height);context.drawImage(bitmap,0,0,size.width,size.height);
      const pixels=context.getImageData(0,0,size.width,size.height);normalizeOcrPixels(pixels.data,size.width,size.height);context.putImageData(pixels,0,0);
      prepared=await canvas.convertToBlob({type:'image/png'});
    }finally{bitmap.close();}
    let pass=0;
    const base=new URL('./',scope.location.href).href;
    engine=await createWorker(['eng','chi_sim'],OEM.LSTM_ONLY,{
      workerPath:base+'worker.min.js',workerBlobURL:false,
      corePath:base+'tesseract-core-lstm.wasm.js',langPath:base+'lang',cachePath:'clarity-ocr-v7',
      logger:message=>scope.postMessage({type:'progress',progress:message.status==='recognizing text'?.35+.3*pass+.3*message.progress:.05+.25*message.progress}),
      errorHandler:()=>{scope.postMessage({type:'error'});scope.close();}
    });
    await engine.setParameters({tessedit_pageseg_mode:PSM.AUTO,preserve_interword_spaces:'1',user_defined_dpi:'300'});
    let result=await engine.recognize(prepared,{rotateAuto:true});
    if(result.data.confidence<65||!result.data.text.trim()){
      pass=1;await engine.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
      const retry=await engine.recognize(prepared,{rotateAuto:true});
      if(retry.data.text.trim()&&(!result.data.text.trim()||retry.data.confidence>result.data.confidence))result=retry;
    }
    scope.postMessage({type:'progress',progress:1});
    scope.postMessage({type:'result',text:result.data.text,confidence:result.data.confidence});
  }catch{scope.postMessage({type:'error'});}
  finally{await engine?.terminate();scope.close();}
};
