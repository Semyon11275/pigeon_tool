'use strict';
// Sandboxed preload runs in an isolated world. No Node capability is exposed to the site.
const {ipcRenderer}=require('electron');
const deep=process.argv.includes('--pigeon-deep');
const found=new Map();
function abs(s){
  if(!s || !s.trim())return null;
  try{
    const u=new URL(s,document.baseURI);
    if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.href.length>8192)return null;
    return u.href;
  }catch{return null;}
}
function best(set){
  return (set||'').split(',').map(entry=>entry.trim().split(/\s+/))
    .sort((a,b)=>(parseFloat(b[1])||1)-(parseFloat(a[1])||1))
    .map(row=>abs(row[0])).find(Boolean);
}
function collect(){
  const pexels=/(^|\.)pexels\.com$/i.test(location.hostname);
  function add(src,preview,label){
    if(!src||found.size>=200)return;
    const u=new URL(src);
    const photo=pexels && u.hostname==='images.pexels.com' && u.pathname.match(/^\/photos\/(\d+)\//);
    const key=photo?'photo:'+photo[1]:src;
    if(!found.has(key))found.set(key,{src,preview:preview||src,label:(label||'').slice(0,100),photo:!!photo});
  }
  for(const i of document.images){
    const preview=abs(i.currentSrc)||abs(i.getAttribute('src'));
    const lazy=abs(i.dataset.original)||abs(i.dataset.src)||abs(i.dataset.lazySrc)||abs(i.dataset.actualsrc);
    const hi=best(i.dataset.srcset||i.srcset);
    const src=hi||lazy||preview;
    add(src, lazy||preview,i.alt);
    if(found.size>=200)break;
  }
  for(const el of document.querySelectorAll('video[poster]'))add(abs(el.poster));
  for(const el of document.querySelectorAll('meta[property="og:image"],link[rel="image_src"],meta[name="twitter:image"]'))add(abs(el.content||el.href));
  return Array.from(found.values());
}
window.addEventListener('DOMContentLoaded',async()=>{
  if(!process.isMainFrame)return;
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  // Intermediate documents may navigate away on their own. Never collect a waiting page's logo.
  const waiting=()=>/请稍候|请稍等|just a moment|checking your browser|verify you are human|attention required|access denied/i.test(document.title);
  for(let i=0;waiting() && i<40;i++)await pause(250);
  if(waiting()){ipcRenderer.send('page:found',{pending:true});return;}
  let last=0,stable=0,rows=[];
  const pexels=/(^|\.)pexels\.com$/i.test(location.hostname);
  for(let i=0;i<(deep?30:pexels?22:10);i++){
    rows=collect();
    stable=last===rows.length?stable+1:0;
    last=rows.length;
    if(rows.length>=200 || (!deep && rows.length && stable>=2 && i>=3 && (!pexels||rows.some(r=>r.photo))))break;
    if(deep && stable>=4 && window.scrollY+innerHeight>=document.documentElement.scrollHeight-2)break;
    if(deep || i<3)window.scrollBy(0,innerHeight*.9);
    await pause(deep?250:155);
  }
  if(waiting()){ipcRenderer.send('page:found',{pending:true});return;}
  if(pexels && rows.some(r=>r.photo))rows.sort((a,b)=>Number(b.photo)-Number(a.photo));
  ipcRenderer.send('page:found',{title:document.title.slice(0,140),page:location.href,rows,
    direct:/^(image\/|video\/mp4)/.test(document.contentType)});
},{once:true});
