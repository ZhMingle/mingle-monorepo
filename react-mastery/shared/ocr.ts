export const visionMaxBytes=3*1024*1024;
export const visionMaxEdge=2400;
export const visionBodyLimit=4*1024*1024+1024;
export type AiImage={mimeType:'image/jpeg';data:string};
export type ImageTranscription={text:string;uncertainLines:string[];provider:string};
