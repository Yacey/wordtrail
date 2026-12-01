// Audio stays on the extension origin, independent of a site's media policy.
"use strict";
function connect(event){
 if(event.source!==parent||event.data?.channel!=="wordtrail-audio"||!event.ports[0])return;
 window.removeEventListener("message",connect);
 const port=event.ports[0];let audio=null,url=null;
 const cleanup=()=>{if(audio){audio.pause();audio.src="";audio=null;}if(url){URL.revokeObjectURL(url);url=null;}};
 port.onmessage=async e=>{
  if(e.data?.type==="stop"){cleanup();return;}
  if(e.data?.type!=="play"||!Array.isArray(e.data.clips)||e.data.clips.length>20)return;
  try{
   for(const clip of e.data.clips){
    cleanup();if(!["audio/mpeg","audio/mp3","audio/wav","audio/ogg"].includes(clip.mime)||clip.base64.length>7*1024*1024)throw new Error("Invalid audio");
    const bytes=Uint8Array.from(atob(clip.base64),c=>c.charCodeAt(0));url=URL.createObjectURL(new Blob([bytes],{type:clip.mime}));audio=new Audio(url);audio.playbackRate=Math.min(1.2,Math.max(.7,Number(e.data.rate)||1));
    await new Promise((resolve,reject)=>{audio.onended=resolve;audio.onerror=reject;audio.onplaying=()=>port.postMessage({type:"start"});audio.play().catch(reject);});
   }
   cleanup();port.postMessage({type:"end"});
  }catch{cleanup();port.postMessage({type:"error"});}
 };
 port.postMessage({type:"ready"});
}
window.addEventListener("message",connect);
