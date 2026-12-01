// Verify actual archives using the system extractor, including Chinese filenames.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {versions} from './version.mjs';
const root=path.resolve(import.meta.dirname,'..'),project=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
const label=process.env.WORDTRAIL_PACKAGE_LABEL||'';
if(label&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label))throw new Error('无效的预览标识');
const version=versions(project).extensionVersion+(label?'-'+label:'');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'wordtrail-package-'));
try{
 for(const kind of ['chrome-edge','firefox','source','stanza-service']){
  const file=path.join(root,'releases',`wordtrail-${kind}-${version}.zip`),dest=path.join(temp,kind);
  execFileSync('unzip',['-tq',file],{stdio:'pipe'});
  execFileSync('unzip',['-qo',file,'-d',dest],{stdio:'pipe'});
  if(['chrome-edge','firefox'].includes(kind)){
   const manifest=JSON.parse(await fs.readFile(path.join(dest,'manifest.json'),'utf8'));assert.equal(manifest.version,versions(project).extensionVersion);
   for(const name of ['朗读服务说明.md','验收指南.md','词典数据说明.md'])assert.equal(await fs.readFile(path.join(dest,'docs',name),'utf8'),await fs.readFile(path.join(root,'docs',name),'utf8'));
  }else if(kind==='source')assert.equal(JSON.parse(await fs.readFile(path.join(dest,'package.json'),'utf8')).version,project.version);
  else assert.equal(await fs.readFile(path.join(dest,'services/stanza/server.py'),'utf8'),await fs.readFile(path.join(root,'services/stanza/server.py'),'utf8'));
  console.log('PASS',kind,'ZIP CRC、系统解压、中文文件名与版本 / 内容核对');
 }
}finally{await fs.rm(temp,{recursive:true,force:true});}
