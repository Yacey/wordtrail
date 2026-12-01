const {test}=require('node:test');const assert=require('node:assert/strict');
require('../src/shared/insights.js');require('../src/shared/core.js');const S=require('../src/shared/speech-service.js');const speech=require('../src/shared/speech.js');
const response=()=>new Response(new Uint8Array([73,68,51,1]),{headers:{'content-type':'audio/mpeg'}});
test('natural English voices are preferred and long Google speech is split without losing words',()=>{
 const voice=speech.bestVoice([{name:'Alex',lang:'en-US'},{name:'Microsoft Jenny Online (Natural)',lang:'en-US'},{name:'Chinese Neural',lang:'zh-CN'}]);assert.match(voice.name,/Microsoft/);
 const text='The growth of artificial intelligence creates new opportunities for learners. '.repeat(10).trim(),parts=S.splitText(text);assert.ok(parts.every(p=>p.length<=180));assert.equal(parts.join(' '),text);
 assert.throws(()=>S.clean({region:'eastasia.evil.example'}));assert.deepEqual(S.originsFor(S.clean({provider:'azure',region:'eastasia'})),['https://eastasia.tts.speech.microsoft.com/*']);
});
test('cloud speech uses fixed providers, escapes SSML, omits cookies and isolates credential caches',async()=>{
 const calls=[],engine=S.create({fetcher:async(url,options)=>{calls.push({url,options});return response();}});
 const cfg=S.clean({provider:'azure',key:'dummy-test-key'});const text='The result (AI) is useful & clear.';
 const first=await engine.synthesize(text,cfg);await engine.synthesize(text,cfg);assert.equal(calls.length,1);assert.equal(first.clips[0].mime,'audio/mpeg');assert.ok(!JSON.stringify(first).includes('dummy-test-key'));
 assert.equal(calls[0].url,'https://eastasia.tts.speech.microsoft.com/cognitiveservices/v1');assert.match(calls[0].options.body,/useful &amp; clear/);assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.headers['Ocp-Apim-Subscription-Key'],'dummy-test-key');
 await engine.synthesize(text,{...cfg,key:'changed-key'});assert.equal(calls.length,2);
 await engine.synthesize(text,S.clean({provider:'google'}));assert.match(calls.at(-1).url,/^https:\/\/translate.googleapis.com\/translate_tts\?/);assert.ok(!calls.at(-1).options.headers);assert.equal(S.publicConfig(cfg).key,undefined);
});
test('speech failures remain visible and no cloud synthesis occurs for system speech',async()=>{
 const local=S.create({fetcher:async()=>{throw new Error('should not fetch');}});await assert.rejects(()=>local.synthesize('English sentence.',S.clean({})),/系统/);
 for(const status of [401,429,500]){const engine=S.create({fetcher:async()=>new Response('',{status})});await assert.rejects(()=>engine.synthesize('English sentence.',S.clean({provider:'google'})),/授权|额度|不可用/);}
 const engine=S.create({fetcher:async()=>new Response('{}',{headers:{'content-type':'application/json'}})});await assert.rejects(()=>engine.synthesize('English sentence.',S.clean({provider:'google'})),/有效音频/);
});
test('background protects speech settings and credentials from pages and the audio iframe',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');let listener,store={};
 const api={runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},onInstalled:{addListener(){}},onStartup:{addListener(){}}},storage:{local:{get:async key=>({[key]:store[key]}),set:async v=>Object.assign(store,v)}},permissions:{contains:async()=>true},action:{},contextMenus:{onClicked:{addListener(){}}},alarms:{onAlarm:{addListener(){}}},tabs:{}};
 const context=vm.createContext({chrome:api,WordTrail:globalThis.WordTrail,WordTrailDictionary:{DEFAULT_CONFIG:{onlineEnabled:false},create:()=>({})},WordTrailSpeechService:{...S,create:()=>S.create({fetcher:async()=>response()})},console});vm.runInContext(fs.readFileSync(require.resolve('../src/background.js'),'utf8'),context);
 const invoke=(msg,url='chrome-extension://test/app.html')=>new Promise(resolve=>listener({channel:'wordtrail',...msg},{id:'test',url},resolve));
 const config={provider:'azure',key:'private-test-speech-key',region:'eastasia'};
 assert.equal((await invoke({type:'SET_SPEECH_CONFIG',config},'https://example.org')).ok,false);assert.equal((await invoke({type:'SET_SPEECH_CONFIG',config})).ok,true);
 assert.equal((await invoke({type:'GET_SPEECH_CONFIG'},'https://example.org')).ok,false);assert.ok(!JSON.stringify(await invoke({type:'GET_SPEECH_STATUS'},'https://example.org')).includes(config.key));
 assert.equal((await invoke({type:'SYNTHESIZE_SPEECH',text:'A test sentence.'},'chrome-extension://test/speech-player.html')).ok,false);
 const result=await invoke({type:'SYNTHESIZE_SPEECH',text:'A test sentence.'},'https://example.org');assert.equal(result.ok,true);assert.ok(!JSON.stringify(result).includes(config.key));
 await invoke({type:'SET_SPEECH_CONFIG',config:{provider:'system',clearKey:true}});assert.equal((await invoke({type:'GET_SPEECH_CONFIG'})).data.keyConfigured,false);
});
