'use strict';
// Web imports use response bytes, not the URL suffix (many CDNs negotiate WebP/AVIF).
function webUrl(input) {
  let u;
  try { u=new URL(input); } catch { throw Error('链接格式无效'); }
  if (!['https:','http:'].includes(u.protocol) || u.username || u.password) throw Error('请使用普通 HTTP 或 HTTPS 链接');
  return u.href;
}
function detect(buf){
  if(!buf.length) throw Error('下载内容为空');
  const hex=buf.subarray(0,12).toString('hex');
  const head=buf.subarray(0,64).toString('latin1');
  if(hex.startsWith('89504e470d0a1a0a') && buf.length>=24)return 'png';
  if(hex.startsWith('ffd8ff'))return 'jpg';
  if(/^GIF8[79]a/.test(head))return 'gif';
  if(head.startsWith('RIFF') && head.slice(8,12)==='WEBP')return 'webp';
  if(head.startsWith('BM'))return 'bmp';
  if(hex.startsWith('00000100'))return 'ico';
  if(/^(49492a00|4d4d002a)/.test(hex))return 'tif';
  if(head.startsWith('%PDF-'))return 'pdf';
  if(head.slice(4,8)==='ftyp'){
    if(/avif|avis/.test(head))return 'avif';
    if(/heic|heix|mif1|hevc/.test(head))return 'heic';
    if(/mp4|isom|iso[2-9]|avc1|M4V /.test(head))return 'mp4';
  }
  const start=buf.subarray(0,4096).toString('utf8').trimStart();
  if(/^(?:(?:<\?xml[^>]*>|<!--[\s\S]*?-->|<!DOCTYPE svg[^>]*>)\s*)*<svg[\s>]/i.test(start))return 'svg';
  if(/^(?:<!doctype html|<html|<head|<body)/i.test(start))return 'html';
  throw Error('返回的内容无法识别为图片、PDF 或 MP4，可能是错误页或链接已失效');
}
function cleanName(name){
  const s=Array.from(String(name||'网络图片').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')).slice(0,82).join('').trim().replace(/[. ]+$/,'')||'网络图片';
  return /^(?:con|aux|nul|prn|com\d|lpt\d)(?:\.|$)/i.test(s) ? '_'+s : s;
}
async function download(src,page,request){
  const url=webUrl(src), controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),45000);
  let response;
  const limit=128*1024*1024;
  try{
    response=await request(url,page && page!==src ? webUrl(page) : '',controller.signal);
    if([401,403].includes(response.status) && page && page!==src){
      await response.body?.cancel().catch(()=>{});
      response=await request(url,'',controller.signal);
    }
    if(!response.ok)throw Error('HTTP '+response.status+([401,403].includes(response.status)?'，请在原网页使用扩展的“浏览器下载”':'，请检查链接或稍后重试'));
    const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase().trim();
    if(type==='text/html'||type==='application/xhtml+xml')return {html:true};
    if(Number(response.headers.get('content-length'))>limit)throw Error('超过单文件 128 MiB，请用浏览器下载后导入');
    const chunks=[];
    let size=0;
    if(!response.body)throw Error('下载内容为空');
    const reader=response.body.getReader();
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit)throw Error('超过单文件 128 MiB，请用浏览器下载后导入');
      chunks.push(Buffer.from(value.buffer,value.byteOffset,value.byteLength));
    }
    const buffer=Buffer.concat(chunks,size);
    const ext=detect(buffer);
    return ext==='html'?{html:true}:{buffer,ext};
  } catch(e){
    if(controller.signal.aborted)throw Error('下载超时，请重试或使用浏览器扩展');
    throw e;
  } finally{
    clearTimeout(timer);
    if(response && !response.bodyUsed)response.body?.cancel().catch(()=>{});
    controller.abort();
  }
}

// Shared limit across desktop selection, extension tasks and individual imports.
const pending=[];
let active=0;
function schedule(job){
  return new Promise((resolve,reject)=>{
    pending.push(()=>{
      active++;
      Promise.resolve().then(job).then(resolve,reject).finally(()=>{
        active--;pending.shift()?.();
      });
    });
    if(active<4)pending.shift()();
  });
}
async function mapBatch(items,run,progress){
  const results=new Array(items.length);
  let cursor=0,done=0;
  async function worker(){
    while(cursor<items.length){
      const index=cursor++;
      try {results[index]=await run(items[index],index);}
      catch(e){results[index]={ok:false,error:String(e.message||e).slice(0,180)};}
      progress?.(++done,items.length);
    }
  }
  await Promise.all(Array.from({length:Math.min(4,items.length)},worker));
  return results;
}
module.exports={webUrl,cleanName,download,detect,schedule,mapBatch};
