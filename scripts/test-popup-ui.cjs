const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const base=fs.mkdtempSync(path.join(process.env.PIGEON_TEST_TMP,'popup-'));
app.setPath('userData',base);
const ext=path.resolve(__dirname,'../extension');
fs.cpSync(ext,path.join(base,'extension'),{recursive:true});
const dir=path.join(base,'extension/popup');
fs.writeFileSync(path.join(dir,'mock.js'),`
window.sent=[];
chrome.storage={local:{get:async()=>({}),set:async()=>{}}};
chrome.runtime={sendMessage:(m,cb)=>{
 const data={
  PING:{library:'设计资料库'}, FOLDERS:{folders:[]},
  COLLECT:{pageUrl:'https://example.test',title:'合成页面',items:Array.from({length:40},(_,i)=>({srcUrl:'../icons/icon48.png?'+i,alt:'素材-'+i+'号',w:48,h:48}))},
  TASK_STATUS:{status:'done',saved:1,skipped:0,failed:0,results:[]}
 };
 if(m.type==='SAVE_TASK')window.sent.push(m.items.length);
 cb({ok:true,data:data[m.type]});
}};
`);
const html=path.join(dir,'popup.html');
fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace('<script src="../common.js">','<script src="mock.js"></script><script src="../common.js">'));
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:700,height:575,useContentSize:true});
 await win.loadFile(html);
 for(const w of [700,460]){
  win.setContentSize(w,575);
  const state=await win.webContents.executeJavaScript(`(async()=>{
   const q=s=>document.querySelector(s);
   q('#find').value='素材-2号'; q('#find').oninput();
   const items=q('#grid').children.length, right=q('#btn-save').getBoundingClientRect().right;
   const bottom=q('#btn-save').getBoundingClientRect().bottom;
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true}));
   await new Promise(r=>setTimeout(r,550));
   return {items,right,bottom,sent:window.sent.at(-1),width:innerWidth};
  })()`);
  console.log(state);assert.equal(state.items,1);assert.equal(state.sent,1);
  assert(state.right<=state.width && state.bottom<=576);
 }
 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
