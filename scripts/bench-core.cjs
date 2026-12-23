'use strict';
const lib=require('../lib/library'),core=require('../lib/core-client');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
(async()=>{
 const base=process.env.PIGEON_TEST_TMP;
 if(!base)throw Error('PIGEON_TEST_TMP required');
 const root=await fs.mkdtemp(path.join(base,'benchmark-'));
 await lib.createLibrary(root,'合成图库');
 let built=0;
 for(const size of [2000,20000]){
  while(built<size){
   await Promise.all(Array.from({length:32},async()=>{
    if(built>=size)return;
    const id='A'+String(built++).padStart(8,'0');
    const folder=lib.itemDir(root,id);
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder,'metadata.json'),JSON.stringify({id,name:'图册 '+id,ext:'png',tags:['测试','photo'],folders:[],rating:3,width:1920,height:1080,isDeleted:false}));
   }));
  }
  for(const engine of ['js','rust','rust','js']){
   const start=performance.now();
   const rows=engine==='js'?await lib.scanItems(root):(await core.scan(root)).items;
   assert.equal(rows.length,size);
   console.log(size,engine,Math.round(performance.now()-start),'ms');
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
