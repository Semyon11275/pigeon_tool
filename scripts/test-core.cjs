'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const core=require('../lib/core-client'),lib=require('../lib/library');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'preview-'));
 const root=path.join(dir,'海报.pigeon');
 const header=await lib.createLibrary(root,'海报');
 assert.equal(header.schemaVersion,1);
 assert.equal(header.applicationVersion,'Pigeon '+require('../package.json').version);
 assert(header.libraryId);
 const metaFile=path.join(root,'metadata.json');
 await fs.writeFile(metaFile,JSON.stringify({...header,schemaVersion:2}));
 await assert.rejects(lib.openLibrary(root),/不兼容/);
 const other=path.join(dir,'other');
 await lib.createLibrary(other,'其他');
 await assert.rejects(lib.importFromEagle(other,root),/不兼容/);
 assert.equal(JSON.parse(await fs.readFile(metaFile)).schemaVersion,2);
 const old=JSON.stringify({name:'海报',folders:[],unknown:true});
 await fs.writeFile(metaFile,old);
 assert.equal((await lib.openLibrary(root)).unknown,true);
 assert.equal(await fs.readFile(metaFile,'utf8'),old);
 for(const id of ['a','b','c','bad']){
   const folder=lib.itemDir(root,id);
   await fs.mkdir(folder);
   await fs.writeFile(path.join(folder,'metadata.json'),id==='bad'?'{':JSON.stringify({
     id,name:id==='a'?'海边':'Paper',tags:['蓝色',id],isDeleted:id==='c',url:'private',custom:{keep:1}}));
 }
 const file=path.join(lib.itemDir(root,'a'),'thumbnail.png');
 await fs.copyFile('build/pigeon-256.png',file);
 const before=await fs.readFile(file);
 const result=await core.scan(root);
 assert.equal(result.engine,'rust');
 assert.deepEqual(result.items,(await lib.scanItems(root)).sort((a,b)=>a.id.localeCompare(b.id)));
 assert.deepEqual(result.warnings,['bad.info']);
 const pack=await core.preview(root,['a','b']);
 assert.equal(pack.count,2);assert.equal(pack.missing,1);
 assert(!pack.bytes.toString().includes('private'));
 await assert.rejects(core.preview(root,['c']));
 await assert.rejects(core.preview(root,['../x']));
 await assert.rejects(core.invoke(['validate'],Buffer.from('{}')));
 assert.deepEqual(await fs.readFile(file),before);
 await fs.writeFile('.local/example.json',pack.bytes);
 console.log('PASS Rust scan, JS parity, warnings, preview export, deleted and invalid IDs, version guard');
})().catch(e=>{console.error(e);process.exitCode=1});
