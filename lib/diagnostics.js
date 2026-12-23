'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
// Persist only categories generated locally. Do not serialize arbitrary errors, URLs or arguments.
function codeOf(error){
 const text=String(error?.message||error||'');
 const match=text.match(/\b(?:HTTP \d{3}|ERR_[A-Z_]{2,48}|ENOENT|ENOSPC|EACCES|EPERM|EBUSY)\b/);
 if(match)return match[0];
 if(/超时|timeout/i.test(text))return 'TIMEOUT';
 if(/等待页|验证|访问限制/.test(text))return 'PAGE_NOT_READY';
 if(/网页|内容|格式|图片/.test(text))return 'INVALID_MEDIA';
 return 'FAILED';
}
function createDiagnostics(app){
 const dir=()=>path.join(app.getPath('userData'),'logs');
 let queue=Promise.resolve();
 function record(stage,error){
   const line=JSON.stringify({time:new Date().toISOString(),version:app.getVersion(),stage,code:codeOf(error)})+'\n';
   queue=queue.then(async()=>{
     await fs.mkdir(dir(),{recursive:true});
     const file=path.join(dir(),'errors.jsonl');
     if((await fs.stat(file).catch(()=>null))?.size>=512*1024)await fs.rename(file,file+'.1');
     await fs.appendFile(file,line);
   }).catch(()=>{});
 }
 return {record,async folder(){await queue;await fs.mkdir(dir(),{recursive:true});return dir();}};
}
module.exports={createDiagnostics,codeOf};
