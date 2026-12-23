'use strict';
const {execFile}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs/promises');
const legacy=require('./library');

function invoke(args,bytes){
  const binary=process.resourcesPath && __dirname.includes('app.asar')
    ? path.join(process.resourcesPath,'pigeon-core.exe')
    : path.join(__dirname,'../core/target/release/pigeon-core'+(process.platform==='win32'?'.exe':''));
  return new Promise((resolve,reject)=>{
    const child=execFile(binary,args,{windowsHide:true,timeout:90000,maxBuffer:128*1024*1024},(error,out)=>{
      if(error)return reject(error);
      try{resolve(JSON.parse(out));}catch(e){reject(e);}
    });
    child.stdin.on('error',reject);
    child.stdin.end(bytes);
  });
}

async function scan(root){
  if(process.env.PIGEON_READER==='legacy')return {items:await legacy.scanItems(root),warnings:[],engine:'legacy'};
  let result;
  try{result=await invoke(['scan',root]);}
  catch(e){
    // An unavailable executable can fall back. I/O and format failures must be visible.
    if(e.code!=='ENOENT')throw new Error('读取资料库失败，请检查目录和 metadata.json');
    return {items:await legacy.scanItems(root),warnings:[],engine:'legacy'};
  }
  if(result.protocol!==1 || !Array.isArray(result.items) || !Array.isArray(result.warnings))throw new Error('读取器协议不匹配');
  return {...result,engine:'rust'};
}

async function readPreview(file,nativeImage){
  const stat=await fs.lstat(file);
  if(!stat.isFile() || stat.size>8*1024*1024)return null;
  const buf=await fs.readFile(file);
  if(buf.length<24 || buf.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return null;
  const width=buf.readUInt32BE(16),height=buf.readUInt32BE(20);
  if(!width || !height || Math.max(width,height)>4096)return null;
  if(buf.length<=393216)return buf.toString('base64');
  if(!nativeImage)return null;
  const image=nativeImage.createFromBuffer(buf);
  if(image.isEmpty())return null;
  const small=image.resize(width>=height?{width:256}:{height:256}).toPNG();
  return small.length<=393216?small.toString('base64'):null;
}

async function preview(root,ids,nativeImage){
  if(!Array.isArray(ids)||!ids.length||ids.length>500)throw new Error('请选择 1 至 500 项素材');
  const {items,engine}=await scan(root);
  if(engine!=='rust')throw new Error('手机预览需要 Rust 核心');
  const byId=new Map(items.filter(i=>!i.isDeleted).map(i=>[i.id,i]));
  const rows=[];
  let size=0;
  for(const id of new Set(ids)){
    const item=byId.get(id);
    if(!item)throw new Error('所选素材已经变化，请刷新后重新选择');
    let thumb=null;
    const file=path.join(legacy.itemDir(root,id),'thumbnail.png');
    try{
      thumb=await readPreview(file,nativeImage);
    }catch(e){if(e.code!=='ENOENT')throw e;}
    const row={id,name:item.name,tags:Array.isArray(item.tags)?item.tags.filter(t=>typeof t==='string'):[],thumb};
    size+=Buffer.byteLength(JSON.stringify(row))+1;
    if(size+64>16777216)throw new Error('预览包超过 16 MiB，请分批导出');
    rows.push(row);
  }
  const bytes=Buffer.from(JSON.stringify({format:'pigeon.preview',version:1,items:rows}));
  const {count}=await invoke(['validate'],bytes);
  if(count!==rows.length)throw new Error('预览包校验失败');
  return {bytes,count,missing:rows.filter(i=>!i.thumb).length};
}
module.exports={scan,preview,invoke};
