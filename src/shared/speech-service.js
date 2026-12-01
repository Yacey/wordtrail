(function(root){
 "use strict";
 const DEFAULT_CONFIG={provider:"system",key:"",region:"eastasia",voice:"en-US-JennyNeural",rate:1};
 const VOICES={"en-US-JennyNeural":"Jenny · 美式女声","en-US-GuyNeural":"Guy · 美式男声","en-GB-SoniaNeural":"Sonia · 英式女声"};
 function clean(input={},previous=DEFAULT_CONFIG){
  const c={...DEFAULT_CONFIG,...previous,...input};
  c.provider=["google","azure"].includes(c.provider)?c.provider:"system";
  c.key=input.clearKey?"":String(input.key||previous.key||"").trim().slice(0,512);
  c.region=String(c.region||"eastasia").trim().toLowerCase();
  if(!/^[a-z][a-z0-9]{1,39}$/.test(c.region))throw new Error("请填写有效的 Azure Speech 区域，例如 eastasia。");
  c.voice=Object.hasOwn(VOICES,c.voice)?c.voice:DEFAULT_CONFIG.voice;
  c.rate=Number(c.rate);if(!Number.isFinite(c.rate)||c.rate<0.7||c.rate>1.2)throw new Error("语速需在 0.7–1.2 之间。");
  return {provider:c.provider,key:c.key,region:c.region,voice:c.voice,rate:c.rate};
 }
 function originsFor(c){return c.provider==="google"?["https://translate.googleapis.com/*"]:c.provider==="azure"?[`https://${c.region}.tts.speech.microsoft.com/*`]:[];}
 const publicConfig=c=>({provider:c.provider,region:c.region,voice:c.voice,rate:c.rate,keyConfigured:!!c.key});
 function splitText(value,limit=180){
  const result=[];let text=String(value).trim();
  while(text.length>limit){let end=text.lastIndexOf(" ",limit);if(end<limit/2)end=limit;if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;result.push(text.slice(0,end));text=text.slice(end).trimStart();}
  if(text)result.push(text);return result;
 }
 const xml=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
 function create({fetcher=(...args)=>fetch(...args),now=()=>Date.now()}={}){
  const cache=new Map();
  async function audio(url,options={}){
   let r;try{r=await fetcher(url,{...options,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal:AbortSignal.timeout(15000)});}catch{throw new Error("在线朗读连接失败或超时，请检查网络或选择系统语音。");}
   if(!r.ok)throw new Error([401,403].includes(r.status)?"朗读授权失败，请检查 Speech 密钥与区域。":r.status===429?"朗读请求过于频繁或额度已用完，请稍后重试。":`朗读服务暂时不可用（${r.status}）。`);
   const mime=(r.headers.get("content-type")||"").split(";")[0];
   if(!/^(audio\/|application\/octet-stream$)/.test(mime))throw new Error("朗读服务未返回有效音频。");
   if(Number(r.headers.get("content-length"))>5*1024*1024)throw new Error("朗读音频过大。");
   const bytes=new Uint8Array(await r.arrayBuffer());if(!bytes.length||bytes.length>5*1024*1024)throw new Error("朗读音频为空或过大。");
   let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   return {mime:mime.startsWith("audio/")?mime:"audio/mpeg",base64:btoa(binary)};
  }
  async function synthesize(value,options){
   const text=root.WordTrail.normalizeTerm(value).text,c=clean(options,options);
   if(c.provider==="system")throw new Error("系统语音无需在线合成。");
   if(c.provider==="azure"&&!c.key)throw new Error("请先填写 Azure Speech 密钥；翻译密钥不能直接代替 Speech 密钥。");
   const fingerprint=JSON.stringify([text,c]),hit=cache.get(fingerprint);if(hit&&now()-hit.at<600000)return hit.data;
   const clips=[];
   for(const chunk of c.provider==="google"?splitText(text):[text]){
    if(c.provider==="google")clips.push(await audio(`https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=en-US&q=${encodeURIComponent(chunk)}`));
    else clips.push(await audio(`https://${c.region}.tts.speech.microsoft.com/cognitiveservices/v1`,{method:"POST",headers:{"Content-Type":"application/ssml+xml","Ocp-Apim-Subscription-Key":c.key,"X-Microsoft-OutputFormat":"audio-24khz-48kbitrate-mono-mp3"},body:`<speak version="1.0" xml:lang="en-US"><voice name="${c.voice}">${xml(chunk)}</voice></speak>`}));
   }
   const data={clips,rate:c.rate,provider:c.provider};cache.set(fingerprint,{at:now(),data});while(cache.size>5)cache.delete(cache.keys().next().value);return data;
  }
  return {synthesize,clearCache:()=>cache.clear()};
 }
 root.WordTrailSpeechService={DEFAULT_CONFIG,VOICES,clean,originsFor,publicConfig,splitText,create};
 if(typeof module!=="undefined"&&module.exports)module.exports=root.WordTrailSpeechService;
})(globalThis);
