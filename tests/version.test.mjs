import {test} from 'node:test';import assert from 'node:assert/strict';import {versions} from '../scripts/version.mjs';
test('release uses SemVer while development retains numeric build identifiers',()=>{
 const p={version:'1.2.0',wordtrail:{buildNumber:6,channel:'development'}};
 assert.equal(versions(p).extensionVersion,'1.2.0.6');assert.equal(versions({...p,wordtrail:{...p.wordtrail,channel:'release'}}).extensionVersion,'1.2.0');
 assert.throws(()=>versions({...p,wordtrail:{...p.wordtrail,channel:'preview'}}));
 assert.throws(()=>versions({...p,version:'1.02.0'}));assert.throws(()=>versions({...p,wordtrail:{buildNumber:65536}}));
});
