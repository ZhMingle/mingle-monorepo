import {useEffect,useRef,useState} from 'react';
import {ImagePlus,LoaderCircle,Sparkles,X} from 'lucide-react';
import {useLanguage} from './language.tsx';
import {request} from './api.ts';
import {recognizeImage,prepareImageForAI,validateOcrImage,ocrMaxPixels} from './english-ocr.ts';
import type {ImageTranscription} from '../shared/ocr.ts';
import './english-image-input.css';

export default function EnglishImageInput({image,onImage,onText}:{image:File|null;onImage:(image:File|null)=>void;onText:(text:string)=>void}){
  const {language}=useLanguage();const say=(zh:string,en:string)=>language==='zh'?zh:en;
  const picker=useRef<HTMLInputElement>(null),generation=useRef(0),cancelJob=useRef<(()=>void)|null>(null);
  const [preview,setPreview]=useState(''),[reading,setReading]=useState<'local'|'ai'|null>(null);
  const [progress,setProgress]=useState(0),[result,setResult]=useState(''),[error,setError]=useState(''),[warning,setWarning]=useState(''),[provider,setProvider]=useState('');
  useEffect(()=>{
    const ticket=++generation.current;setResult('');setError('');setWarning('');setProvider('');setProgress(0);setPreview('');setReading(null);
    if(!image)return;
    let url='';
    void(async()=>{try{
      validateOcrImage(image);const bitmap=await createImageBitmap(image);
      const pixels=bitmap.width*bitmap.height;bitmap.close();
      if(ticket!==generation.current)return;
      if(pixels>ocrMaxPixels)throw Error('图片尺寸太大，请裁剪后重试。 / Crop this large image before trying again.');
      url=URL.createObjectURL(image);setPreview(url);
    }catch(cause){if(ticket===generation.current)setError((cause as Error).message);}})();
    return()=>{generation.current++;cancelJob.current?.();cancelJob.current=null;if(url)URL.revokeObjectURL(url);};
  },[image]);
  function stop(){generation.current++;cancelJob.current?.();cancelJob.current=null;setReading(null);}
  async function read(mode:'local'|'ai'){
    if(!image||!preview||reading)return;
    cancelJob.current?.();const ticket=++generation.current;
    setReading(mode);setError('');setWarning('');setProgress(0);
    try{
      let text:string;
      if(mode==='ai'){
        const controller=new AbortController();cancelJob.current=()=>controller.abort();
        const prepared=await prepareImageForAI(image);if(ticket!==generation.current)return;
        const response=await request<ImageTranscription>('english/ocr',{image:prepared},controller.signal);
        if(ticket!==generation.current)return;
        text=response.text;setProvider(response.provider);
        if(response.uncertainLines.length||text.includes('[看不清]'))setWarning(say('部分手写内容不确定，已标记 [看不清]，请对照原图核对。','Some handwriting is uncertain. Check spans marked [看不清] against the image.'));
      }else{
        const job=recognizeImage(image,value=>{if(ticket===generation.current)setProgress(current=>Math.max(current,value));});cancelJob.current=job.cancel;
        const response=await job.promise;if(ticket!==generation.current)return;
        text=response.text;setProvider(say('本地 OCR · 图片未上传','Local OCR · image not uploaded'));
        if(response.confidence===null||response.confidence<65)setWarning(say('本地识别把握较低，可能漏行或误读。手写笔记建议改用 AI 识别。','Local recognition is uncertain and may miss or misread lines. Try AI for handwriting.'));
        else if(text.replace(/[^\p{L}\p{N}]/gu,'').length<10)setWarning(say('本地只识别到少量文字，请检查是否漏行。手写照片建议用 AI 识别。','Only a little text was detected. Check for missing lines; try AI for handwriting.'));
      }
      if(!text.trim())throw Error(say('没有识别到文字。手写照片可尝试 AI 识别，或裁剪后重试。','No text found. Try AI for handwriting, or crop the photo and retry.'));
      setResult(text);
    }catch(cause){if(ticket===generation.current&&(cause as Error).name!=='AbortError')setError((cause as Error).message);}
    finally{if(ticket===generation.current){setReading(null);cancelJob.current=null;}}
  }
  return <div className="english-image-input">
    <div className="english-image-tools"><button type="button" className="secondary" onClick={()=>picker.current?.click()}><ImagePlus size={16}/>{say('选择图片识字','Read text from image')}</button><small>{say('也可直接粘贴截图 · 英文 / 简体中文','Or paste a screenshot · English / Simplified Chinese')}</small><input ref={picker} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label={say('选择识别文字的图片','Choose an image to read')} onChange={event=>{const file=event.currentTarget.files?.[0];if(file)onImage(file);event.currentTarget.value='';}}/></div>
    {image&&<div className="english-image-preview">
      <div className="english-image-preview-heading"><strong>{say('图片文字识别','Text from image')}</strong><button type="button" className="icon-button" aria-label={say('取消图片识别','Cancel image recognition')} onClick={()=>onImage(null)}><X size={17}/></button></div>
      {preview&&<img src={preview} alt={say('待识别的图片','Image to read')}/>}
      <p className="english-image-help">{say('手写笔记、拍照和中英混排建议用 AI。点击 AI 识别会发送这张图片，沿用当前 AI 连接与额度；本地识别适合印刷体，图片不上传。','Use AI for handwriting, photos and mixed Chinese/English. Clicking AI sends this image using your current AI connection and allowance. Local OCR suits printed text and keeps the image in your browser.')}</p>
      <div className="english-image-actions"><button type="button" className="secondary" disabled={!preview||!!reading} onClick={()=>void read('ai')}><Sparkles size={16}/>{say('AI 识别手写 / 照片','AI · handwriting / photo')}</button><button type="button" className="secondary" disabled={!preview||!!reading} onClick={()=>void read('local')}>{say('本地识别印刷体','Local · printed text')}</button>{reading&&<button type="button" className="secondary" onClick={stop}>{say('停止识别','Stop recognition')}</button>}</div>
      {reading&&<div role="status" className="english-image-progress"><LoaderCircle size={17} className="spin"/>{reading==='ai'?say('AI 正在读取图片…','AI is reading the image…'):<>{say('本地正在识别…','Reading locally…')} {Math.round(progress*100)}%<progress max="1" value={progress}/></>}</div>}
      {error&&<p role="alert" className="english-image-error">{error}</p>}
      {warning&&<p role="status" className="english-image-warning">{warning}</p>}
      {result&&<><small className="english-image-provider">{provider}</small><label className="english-image-result">{say('核对或修改识别结果','Check or edit the recognized text')}<textarea value={result} maxLength={20000} rows={7} onChange={event=>setResult(event.target.value)}/></label><button type="button" className="secondary" disabled={!!reading||!result.trim()} onClick={()=>{try{onText(result);}catch(cause){setError((cause as Error).message);}}}>{say('将文字加入输入框','Add text to input')}</button></>}
    </div>}
  </div>;
}
