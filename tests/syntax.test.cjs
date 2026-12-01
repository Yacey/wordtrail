const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Insights = require('../src/shared/insights.js');
const Core = require('../src/shared/core.js');
const Syntax = require('../src/shared/syntax.js');
require('../src/shared/syntax-ui.js');
const sentence = 'The book that I bought yesterday is useful because it explains the topic clearly.';
const words = ['The','book','that','I','bought','yesterday','is','useful','because','it','explains','the','topic','clearly','.'];
const heads = [1,7,4,4,1,4,7,-1,10,10,7,12,10,10,7];
const relations = ['det','nsubj','obj','nsubj','acl:relcl','advmod','cop','root','mark','nsubj','advcl','det','obj','advmod','punct'];
let position = 0;
const tokens = words.map((text,i) => { const start = sentence.indexOf(text,position); position = start+text.length; return { text, start, end:position, head:heads[i], relation:relations[i], pos:i===7?'ADJ':'NOUN', lemma:text.toLowerCase() }; });
const stanza = { provider:'stanza', text:sentence, tokens, sentences:[{tree:'(ROOT (S (NP (DT The) (NN book)) (VP (VBZ is) (ADJP (JJ useful))) (. .)))'}] };
const cloud = { ok:true,response:{sentences:[{words:tokens.map((t,i)=>({token:t.text,position:i,startingPos:t.start,endingPos:t.end,parentPosition:t.head<0?null:t.head,relationToParent:t.relation==='acl:relcl'?'rcmod':t.relation,partOfSpeech:t.pos,lemma:t.lemma}))}]} };
const response = (data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});

test('parsers normalize real dependency relations into subject, predicate and clause reading cues', async () => {
  const parsed = Syntax.textRazorResult(cloud,sentence,()=>123);
  assert.equal(parsed.provider,'textrazor'); assert.ok(parsed.notes.some(n=>n.label==='主语'&&n.text==='The book'));
  assert.ok(parsed.notes.some(n=>n.label==='定语从句'&&n.text.includes('修饰 book')));
  assert.ok(parsed.notes.some(n=>n.label==='状语从句'&&n.text.includes('because')));
  const copy = Insights.cleanSyntax(stanza); copy.notes = Syntax.explain(copy);
  assert.ok(copy.notes.some(n=>n.label==='核心表语 / 谓词'&&n.text==='is useful'));
  assert.equal(copy.sentences.length,1);
});
test('TextRazor sends only selected text to its fixed endpoint and caches by provider and credentials', async () => {
  const calls=[]; const engine=Syntax.create({fetcher:async(url,options)=>{calls.push({url,options}); return response(cloud);}});
  const config={provider:'textrazor',key:'controlled-test-key'};
  const parsed=await engine.analyze(sentence,config); await engine.analyze(sentence,config);
  assert.equal(calls.length,1); assert.equal(calls[0].url,'https://api.textrazor.com/');
  const form=new URLSearchParams(calls[0].options.body);assert.equal(form.get('text'),sentence);assert.equal(form.get('extractors'),'words,dependency-trees');
  assert.equal(calls[0].options.headers['X-TextRazor-Key'],'controlled-test-key');assert.equal(calls[0].options.credentials,'omit');assert.equal(calls[0].options.redirect,'error');
  assert.ok(!JSON.stringify(parsed).includes('controlled-test-key'));
  await engine.analyze(sentence,{...config,key:'another-test-key'});assert.equal(calls.length,2);
  engine.clearCache();assert.equal(engine.cached(sentence,config),null);
});
test('Stanza accepts local or HTTPS endpoints, uses its optional token, and local rules send no request', async () => {
  const calls=[];const engine=Syntax.create({fetcher:async(url,options)=>{calls.push({url,options});return response(stanza);}});
  const result=await engine.analyze(sentence,{provider:'stanza',stanzaUrl:'http://127.0.0.1:8765/',stanzaToken:'controlled-token'});
  assert.equal(result.provider,'stanza');assert.equal(calls[0].url,'http://127.0.0.1:8765/analyze');
  assert.equal(calls[0].options.headers.Authorization,'Bearer controlled-token');assert.deepEqual(JSON.parse(calls[0].options.body),{text:sentence});
  assert.equal((await engine.analyze(sentence,{provider:'local'})).provider,'local');assert.equal(calls.length,1);
  for(const endpoint of ['https://user:password@example.org','http://example.org','file:///tmp/service','https://example.org?secret=x'])assert.throws(()=>Syntax.endpoint(endpoint));
  assert.deepEqual(Syntax.originsFor({provider:'stanza',stanzaUrl:'http://127.0.0.1:8765'}),['http://127.0.0.1/*']);
});
test('permission, quota, invalid schema and malformed token data fail without pretending to be professional results', async () => {
  for(const status of [401,403,429,503]){
    const engine=Syntax.create({fetcher:async()=>response({},status)});
    await assert.rejects(()=>engine.analyze(sentence,{provider:'textrazor',key:'test'}),/授权|额度|加载/);
  }
  const engine=Syntax.create({fetcher:async()=>response({tokens:[{start:0,end:999999,head:0}]})});
  await assert.rejects(()=>engine.analyze(sentence,{provider:'stanza'}),/有效/);
  assert.equal(Insights.cleanSyntax({...stanza,tokens:[{...tokens[0],head:9999}]}),null);
  await assert.rejects(()=>engine.analyze(sentence,{provider:'textrazor'}),/Key/);
});
test('professional analysis survives JSON and shared wordbooks without credentials or changing review dates', () => {
  const parsed=Insights.cleanSyntax({...stanza,notes:Syntax.explain(stanza),fetchedAt:123});
  let state=Core.applyAction(Core.emptyState(),{type:'SAVE_WORD',text:sentence,meaning:'自己的译文'}).state;
  const due=state.words[0].dueAt;
  state=Core.applyAction(state,{type:'APPLY_INSIGHTS',id:state.words[0].id,insights:{kind:'sentence',syntax:parsed}}).state;
  const restored=Core.applyAction(Core.emptyState(),{type:'IMPORT_BACKUP',backup:{format:'wordtrail-backup',version:1,data:state}}).state;
  assert.deepEqual(restored.words[0].insights.syntax,parsed);assert.equal(restored.words[0].dueAt,due);assert.equal(restored.words[0].meaning,'自己的译文');
});
test('tree display escapes imported content and bounds malformed deeply nested trees', () => {
  assert.ok(globalThis.WordTrailSyntaxUI.treeHtml('(ROOT (S (NN <script>)))').includes('&lt;script&gt;'));
  assert.ok(globalThis.WordTrailSyntaxUI.treeHtml('(ROOT '.repeat(2000)).length < 100000);
  const html=globalThis.WordTrailSyntaxUI.html({...stanza,tokens:tokens.map((t,i)=>({...t,pos:i===8?'SCONJ':i===4?'VBD':t.pos}))});
  assert.ok(html.includes('conj. 从属连词'));assert.ok(html.includes('v. 动词'));
});
test('parenthesized abbreviations stay together in nested phrase chunks', () => {
  const html=globalThis.WordTrailSyntaxUI.treeHtml('(ROOT (S (NP (NP (JJ generative) (JJ artificial) (NN intelligence)) (-LRB- -LRB-) (NP (NNP AI)) (-RRB- -RRB-)) (VP (VBZ helps) (NP (NNS people))) (. .)))');
  assert.ok(html.includes('>(AI)</span>'));
  assert.ok(!html.includes('>(</span>'));assert.ok(!html.includes('>)</span>'));
  assert.ok(html.includes('generative artificial intelligence (AI)'));
});
test('background keeps syntax credentials private, denies webpage configuration writes and saves verified cached results', async () => {
  let listener,store={},allowed=true;
  const engine=Syntax.create({fetcher:async()=>response(stanza)});
  const api={runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:fn=>listener=fn},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
    storage:{local:{get:async key=>({[key]:store[key]&&structuredClone(store[key])}),set:async value=>Object.assign(store,structuredClone(value))}},
    permissions:{contains:async()=>allowed},action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},setTitle:async()=>{}},
    contextMenus:{onClicked:{addListener(){}}},alarms:{onAlarm:{addListener(){}}},tabs:{}};
  const dictionary={DEFAULT_CONFIG:{onlineEnabled:false},create:()=>({lookup:async()=>Insights.clean({kind:'sentence',analysis:Insights.analyzeSentence(sentence)})})};
  const context=vm.createContext({chrome:api,WordTrail:Core,WordTrailInsights:Insights,WordTrailDictionary:dictionary,WordTrailSyntax:{...Syntax,create:()=>engine},crypto:require('node:crypto').webcrypto,console});
  vm.runInContext(fs.readFileSync(require.resolve('../src/background.js'),'utf8'),context);
  const invoke=(message,url='chrome-extension://test/app.html')=>new Promise(resolve=>listener({channel:'wordtrail',...message},{id:'test',url},resolve));
  assert.equal((await invoke({type:'SET_SYNTAX_CONFIG',config:{provider:'stanza',stanzaToken:'private-service-token'}},'https://example.org')).ok,false);
  assert.equal((await invoke({type:'SET_SYNTAX_CONFIG',config:{provider:'stanza',stanzaToken:'private-service-token'}})).ok,true);
  const publicConfig=await invoke({type:'GET_SYNTAX_CONFIG'});assert.ok(!JSON.stringify(publicConfig).includes('private-service-token'));
  assert.equal((await invoke({type:'GET_SYNTAX_CONFIG'},'https://example.org')).ok,false);
  const parsed=await invoke({type:'ANALYZE_SENTENCE',text:sentence},'https://example.org');assert.equal(parsed.ok,true);
  const saved=await invoke({type:'SAVE_WORD',text:sentence},'https://example.org');assert.equal(saved.data.word.insights.syntax.provider,'stanza');
  assert.ok(!JSON.stringify(await invoke({type:'GET_STATE'})).includes('private-service-token'));
  allowed=false;assert.equal((await invoke({type:'ANALYZE_SENTENCE',text:sentence},'https://example.org')).ok,false);
});
