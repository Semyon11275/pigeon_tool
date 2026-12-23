'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'), path=require('node:path'), http=require('node:http'),assert=require('node:assert/strict');
const base=fs.mkdtempSync(path.join(process.env.PIGEON_TEST_TMP,'url-'));
const root=path.join(base,'library');
for(const d of ['userdata','temp','library/images','other/images']) fs.mkdirSync(path.join(base,d),{recursive:true});
for(const key of ['userData','temp'])app.setPath(key,path.join(base,key.toLowerCase()));
for(const dir of [root,path.join(base,'other')])fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify({folders:[],smartFolders:[],tagsGroups:[],quickAccess:[]}));
fs.writeFileSync(path.join(base,'userdata/config.json'),JSON.stringify({lastLibrary:root,libraries:[root],settings:{updates:{checkOnStart:false},ai:{enabled:false}}}));
const png=fs.readFileSync(path.join(__dirname,'../build/pigeon-256.png'));
let peak=0, active=0, retry=false;
const hits=new Map();
const server=http.createServer((req,res)=>{
 const u=req.url;
 hits.set(u,(hits.get(u)||0)+1);
 res.setHeader('Cache-Control','no-store');
 function html(s){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(s)}
 if(u==='/wait')return html('<title>请稍候…</title><img src="/logo.png">');
 if(u==='/gallery')return html(Array.from({length:12},(_,i)=>'<img src="/sample-'+i+'.png">').join(''));
 if(u==='/lazy')return html('<img src="data:," data-src="/高清图.png"><img src="/small.png" srcset="/small.png 200w, /big.png 900w"><img src="/small.png">');
 if(u==='/bad.png'){res.setHeader('Content-Type','application/json');return res.end('{"error":"not an image"}')}
 if(u==='/expired.png')return html('sign in');
 if(u==='/broken.png' && !retry){res.writeHead(403);return res.end('blocked')}
 if(u==='/mixed')return html('<img src="/ok.png"><img src="/broken.png">');
 if(u==='/redirect'){res.writeHead(302,{Location:'/gallery'});return res.end();}
 if(u==='/slow')return html('<img src="/ok.png"><img src="/slow.png">');
 active++;peak=Math.max(peak,active);
 res.once('close',()=>active--);
 setTimeout(()=>{res.setHeader('Content-Type','image/png');res.end(png)},u==='/slow.png'?6500:90);
});
const ready=new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const timer=setTimeout(()=>{console.error('test timed out');app.exit(1)},85000);
let first=true;
app.on('browser-window-created',(_,win)=>{
 if(!first)return;first=false;
 win.webContents.once('did-finish-load',async()=>{try{
 await ready;
 const run=code=>win.webContents.executeJavaScript('(async()=>{'+code+'})().catch(e=>({err:e.message,stack:e.stack}))').then(r=>{if(r?.err)throw Error(JSON.stringify(r));return r});
 const origin='http://127.0.0.1:'+server.address().port;
 const query=async pathname=>run("openUrlModal();$('#url-input').value="+JSON.stringify(origin+pathname)+";await fetchAndShowImages();return {n:document.querySelectorAll('.url-cell').length,msg:$('#url-status').textContent};");
 const list=()=>run('return await api.items.list()');
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 await wait(850);
 assert.equal(await run('return state.root'),root);
 let t=Date.now();const gallery=await query('/gallery');
 const discovery=Date.now()-t;
 assert.equal(gallery.n,12,JSON.stringify(gallery));
 await wait(550);peak=0;t=Date.now();
 await run('await importSelectedImages()');
 const download=Date.now()-t;
 const rows=await list();
 assert.equal(rows.length,12);assert(rows.every(r=>r.url===origin+'/gallery'));
 for(const r of rows)assert(fs.readFileSync(path.join(root,'images',r.id+'.info',r.name+'.'+r.ext)).equals(png));
 console.log(JSON.stringify({discovery,download,peak,items:rows.length}));
 t=Date.now();const direct=await query('/direct.png');
 console.log('direct',Date.now()-t,'ms',hits.get('/direct.png'),'requests',direct.n);
 const bad=await run("return await api.web.importFromUrl('"+origin+"/bad.png','',[]).then(r=>r.ok).catch(()=>false)");
 console.log('saved_invalid',bad);
 if(!process.env.PIGEON_BASELINE){
 assert(!bad);assert.equal(direct.n,0);assert.equal(hits.get('/direct.png'),1);
 assert(peak>1 && peak<=4);
 const mix=await query('/mixed');assert.equal(mix.n,2);
 await wait(300);await run('await importSelectedImages()');
 assert.equal(await run("return document.querySelectorAll('.url-cell.failed.sel').length"),1);
 const count=hits.get('/ok.png');retry=true;
 await run('await importSelectedImages()');
 assert.equal(hits.get('/ok.png'),count);
 assert.equal((await list()).length,15);
 assert.equal((await query('/lazy')).n,3);
 const gate=await query('/wait');assert.equal(gate.n,0);
 await wait(150);
 const log=fs.readFileSync(path.join(base,'userdata/logs/errors.jsonl'),'utf8');
 assert(log.includes('HTTP 403') && !log.includes('127.0.0.1') && !log.includes(root));
 console.log('PASS retry, lazy, waiting page, private diagnostics');
 }
 clearTimeout(timer);app.exit(0);
 }catch(e){console.error(e);app.exit(1)}});
});
require('../main.js');
