(function(root){
 "use strict";
 let current=null;
 const api=root.browser||root.chrome;
 const request=async(type,payload={})=>{const r=await api.runtime.sendMessage({channel:"wordtrail",type,...payload});if(!r?.ok)throw new Error(r?.error||"朗读设置未能读取，请重新加载扩展。");return r.data;};
 function stop(){const previous=current;current=null;root.speechSynthesis?.cancel();previous?.frame?.remove();previous?.port?.close();clearTimeout(previous?.timer);previous?.onEnd?.();}
 function bestVoice(voices){return voices.filter(v=>/^en[-_]/i.test(v.lang)).sort((a,b)=>score(b)-score(a))[0];}
 function score(v){return (/natural|neural|online/i.test(v.name)?100:0)+(/microsoft|google/i.test(v.name)?60:0)+(/samantha|ava|serena|daniel/i.test(v.name)?25:0)+(v.lang==="en-US"?10:0);}
 function speak(text,callbacks={}){
  stop();const active={...callbacks};current=active;
  const finish=(error)=>{if(current!==active)return;current=null;active.frame?.remove();active.port?.close();clearTimeout(active.timer);if(error)callbacks.onError?.(error);else callbacks.onEnd?.();};
  (async()=>{
   const c=api?.runtime?.id?await request("GET_SPEECH_STATUS"):{provider:"system",rate:1};if(current!==active)return;
   if(c.provider==="system"){
    if(!root.speechSynthesis||!root.SpeechSynthesisUtterance)throw new Error("当前浏览器没有可用的英语语音。");
    let voices=root.speechSynthesis.getVoices();
    if(!voices.length){await new Promise(resolve=>{const done=()=>{root.speechSynthesis.removeEventListener?.("voiceschanged",done);clearTimeout(timer);resolve();};const timer=setTimeout(done,400);root.speechSynthesis.addEventListener?.("voiceschanged",done,{once:true});});voices=root.speechSynthesis.getVoices();}
    if(current!==active)return;const u=new root.SpeechSynthesisUtterance(String(text));active.utterance=u;u.lang="en-US";u.rate=c.rate;
    const voice=bestVoice(voices);if(voice){u.voice=voice;u.lang=voice.lang;}
    u.onstart=()=>{if(current===active)callbacks.onStart?.();};u.onend=()=>finish();u.onerror=e=>finish(["canceled","interrupted"].includes(e.error)?null:new Error("暂时无法朗读，请检查英语语音或切换朗读服务。"));root.speechSynthesis.speak(u);return;
   }
   const result=await request("SYNTHESIZE_SPEECH",{text:String(text)});if(current!==active)return;
   const frame=document.createElement("iframe");frame.src=api.runtime.getURL("speech-player.html");frame.allow="autoplay";frame.title="拾词朗读播放器";frame.setAttribute("aria-hidden","true");frame.style.cssText="position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;border:0;left:0;bottom:0;";active.frame=frame;
   active.timer=setTimeout(()=>finish(new Error("当前页面限制在线音频播放，请在拾词单词本中朗读。")),10000);
   frame.onload=()=>{if(current!==active)return;const channel=new MessageChannel();active.port=channel.port1;channel.port1.onmessage=e=>{if(current!==active)return;if(e.data?.type==="ready"){clearTimeout(active.timer);channel.port1.postMessage({type:"play",...result});}else if(e.data?.type==="start")callbacks.onStart?.();else if(e.data?.type==="end")finish();else if(e.data?.type==="error")finish(new Error("在线音频播放失败，可在单词本重试或切换系统语音。"));};frame.contentWindow.postMessage({channel:"wordtrail-audio"},new URL(frame.src).origin,[channel.port2]);};
   document.documentElement.append(frame);
  })().catch(finish);
  return true;
 }
 root.WordTrailSpeech={speak,stop,bestVoice};
 if(typeof module!=="undefined"&&module.exports)module.exports=root.WordTrailSpeech;
})(globalThis);
