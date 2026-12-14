const pdfjsLib = window.pdfjsLib;
if(pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";

const $ = (id) => document.getElementById(id);
const els = Object.fromEntries(["brandPicker","brandCards","newBrandButton","appWorkspace","changeBrandButton","pdfInput","dropzone","dropTitle","filePill","fileName","fileSize","brandInput","brandList","brandHint","examplesInput","priceExamplesInput","startButton","resultBody","statusBadge","progressBox","pageProgress","foundProgress","progressBar","cancelButton","exportButton","toast"].map(id => [id,$(id)]));
const state = { file:null, objectUrl:null, results:new Map(), running:false, cancelled:false, total:0, processed:0, pattern:null, pricePattern:null, profilePattern:null, brandSlug:"", tesseractReady:false, layoutModels:[], nameLayout:null, brands:[] };
const STORAGE_KEY = "stokfiyat.brandProfiles.v1";
const MIGRATION_KEY = "stokfiyat.serverMigration.v1";

if(location.protocol === "file:") location.replace("http://127.0.0.1:4174/");
// Para birimi zorunludur; böylece 117.0629.499 gibi bir stok kodunun
// "117.062" bölümü yanlışlıkla fiyat olarak kabul edilmez.
const DEFAULT_PRICE_SOURCE = String.raw`(?<![\d.,])(?:₺\s*\d{1,3}(?:\.\d{3})*(?:,\d{2,3})?|\d{1,3}(?:\.\d{3})*(?:,\d{2,3})?\s*(?:TL|₺))(?![\d.,])`;

async function apiJson(path,options={}){const response=await fetch(path,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Sunucu isteği başarısız.");return data}
function legacyProfiles(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"{}")}catch{return{}}}
async function saveProfile(){
  const brand=els.brandInput.value.trim(),examples=cleanExamples();if(!brand||!state.pattern)return;
  try{const result=await apiJson("./api/brands.php",{method:"POST",body:JSON.stringify({name:brand,stockPattern:state.pattern,pricePattern:state.pricePattern,exampleCount:Math.max(1,examples.length)})});toast(result.status==="pending"?"Marka yapısı incelemeye gönderildi.":"Marka yapısı güncellendi.");await refreshBrands()}
  catch(error){console.warn(error);toast("Marka yapısı sunucuya kaydedilemedi; tarama devam ediyor.")}
}
async function migrateLegacyProfiles(){
  if(localStorage.getItem(MIGRATION_KEY))return;const old=Object.values(legacyProfiles());
  for(const p of old){const stock=inferPattern(p.examples||[]),price=inferPricePattern(p.priceExamples||[]);if(!p.name||!stock)continue;try{await apiJson("./api/brands.php",{method:"POST",body:JSON.stringify({name:p.name,stockPattern:stock,pricePattern:price,exampleCount:(p.examples||[]).length})})}catch(error){console.warn("Yerel marka taşınamadı",error);return}}
  localStorage.setItem(MIGRATION_KEY,"1");
}
async function refreshBrands(){
  try{await migrateLegacyProfiles();const data=await apiJson("./api/brands.php");state.brands=Array.isArray(data.brands)?data.brands:[]}
  catch(error){console.warn(error);state.brands=Object.values(legacyProfiles()).map(p=>({name:p.name,status:"local",exampleCount:p.examples?.length||0,examples:p.examples||[],priceExamples:p.priceExamples||[]}));}
  const all=state.brands.sort((a,b)=>a.name.localeCompare(b.name,"tr"));els.brandList.replaceChildren(...all.map(x=>Object.assign(document.createElement("option"),{value:x.name})));renderBrandCards(all);
}
function loadBrand(){const key=els.brandInput.value.trim().toLocaleLowerCase("tr-TR"),p=state.brands.find(x=>x.name.toLocaleLowerCase("tr-TR")===key);if(p)openWorkspace(p);else{state.profilePattern=null;state.brandSlug=key;els.examplesInput.readOnly=false;els.priceExamplesInput.readOnly=false;els.brandHint.textContent="Bu markanın bilgileri inceleme için sisteme kaydedilir.";updatePattern()}}
function initials(name){return name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toLocaleUpperCase("tr-TR")}
function renderBrandCards(items=state.brands){
  if(!els.brandCards)return;
  const cards=items.map(profile=>{
    const button=document.createElement("button");button.type="button";button.className="brand-card";
    const avatar=document.createElement("span");avatar.className="brand-avatar";if(profile.logoUpdatedAt&&profile.id){const logo=document.createElement("img");logo.src=`./api/brand-logo.php?id=${profile.id}&v=${encodeURIComponent(profile.logoUpdatedAt)}`;logo.alt="";avatar.append(logo)}else avatar.textContent=initials(profile.name);
    const copy=document.createElement("span");const title=document.createElement("strong");title.textContent=profile.name;copy.append(title);if(profile.status==="pending"){const detail=document.createElement("small");detail.textContent="İnceleme bekliyor";copy.append(detail)}
    const arrow=document.createElementNS("http://www.w3.org/2000/svg","svg");arrow.setAttribute("viewBox","0 0 24 24");arrow.setAttribute("aria-hidden","true");arrow.innerHTML='<path d="M5 12h14m-5-5 5 5-5 5"/>';
    button.append(avatar,copy,arrow);button.addEventListener("click",()=>openWorkspace(profile));return button;
  });
  els.brandCards.replaceChildren(...cards);
}
function openWorkspace(profile=null){
  if(profile){els.brandInput.value=profile.name;els.examplesInput.value=(profile.examples||[]).join("\n");els.priceExamplesInput.value=(profile.priceExamples||[]).join("\n");els.examplesInput.readOnly=true;els.priceExamplesInput.readOnly=true;els.examplesInput.placeholder="Kayıtlı stok bilgisi kullanılacak";els.priceExamplesInput.placeholder="Kayıtlı fiyat bilgisi kullanılacak";state.profilePattern=profile.stockPattern?{stock:profile.stockPattern,price:profile.pricePattern}:null;state.brandSlug=profile.slug||profile.name.toLocaleLowerCase("tr-TR");els.brandHint.textContent=profile.status==="pending"?"Bu marka inceleme bekliyor; kayıtlı bilgiler değiştirilemez.":"Kayıtlı marka bilgileri otomatik yüklendi ve değiştirilemez."}
  else{els.brandInput.value="";els.examplesInput.value="";els.priceExamplesInput.value="";els.examplesInput.readOnly=false;els.priceExamplesInput.readOnly=false;els.examplesInput.placeholder="101.0692.523\n101.0692.524";els.priceExamplesInput.placeholder="65.350,00 TL\n₺39.990";state.profilePattern=null;state.brandSlug="";els.brandHint.textContent="Bu markanın yapısı inceleme için sisteme kaydedilir."}
  els.changeBrandButton.textContent=profile?`${profile.name} · Değiştir`:"Marka değiştir";els.brandPicker.hidden=true;els.appWorkspace.hidden=false;els.changeBrandButton.hidden=false;updatePattern();window.scrollTo({top:0,behavior:"smooth"});
  if(!profile)setTimeout(()=>els.brandInput.focus(),100);
}
function showBrandPicker(){
  if(state.running){toast("Marka değiştirmek için önce taramayı durdurun.");return}
  refreshBrands();els.appWorkspace.hidden=true;els.brandPicker.hidden=false;els.changeBrandButton.hidden=true;window.scrollTo({top:0,behavior:"smooth"});
}
function cleanExamples(){ return els.examplesInput.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); }
function cleanPriceExamples(){ return els.priceExamplesInput.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); }
function escapeRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"); }
function isNameExample(value){
  const words=value.match(/[A-Za-zÇĞİÖŞÜçğıöşü]{2,}/g)||[];
  return /\s/.test(value)&&words.length>=2;
}
function isNamePattern(pattern){return pattern?.mode==="name-column"||pattern?.label==="Ürün/model adı sütunu"}
function inferPattern(examples){
  if(!examples.length)return null;
  if(examples.every(isNameExample))return {source:escapeRe(examples[0]),label:"Ürün/model adı sütunu",mode:"name-column"};
  const compactMixed=examples.every(value=>/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z0-9]+$/.test(value));
  if(compactMixed){
    const lengths=examples.map(value=>value.length),minSeen=Math.min(...lengths),maxSeen=Math.max(...lengths);
    const minLength=examples.length===1?Math.max(5,minSeen-2):minSeen;
    const maxLength=examples.length===1?Math.min(16,maxSeen+3):maxSeen;
    const chars=examples.some(value=>/[a-z]/.test(value))?"A-Za-z0-9":"A-Z0-9",letters=examples.some(value=>/[a-z]/.test(value))?"A-Za-z":"A-Z";
    const body=`[${chars}]{${minLength},${maxLength}}`;
    return {source:`(?<![A-Za-z0-9])(?=${body}(?![A-Za-z0-9]))(?=[${chars}]*[${letters}])(?=[${chars}]*\\d)${body}(?![A-Za-z0-9])`,label:`Harf ve rakam içeren ${minLength}–${maxLength} karakter`};
  }
  const tokenize=s=>s.match(/\d+|[A-Za-zÇĞİÖŞÜçğıöşü]+|[^\dA-Za-zÇĞİÖŞÜçğıöşü]+/g)||[];
  const groups=examples.map(tokenize); const base=groups[0];
  if(groups.some(g=>g.length!==base.length))return {source:escapeRe(examples[0]),label:"Tam eşleşme: "+examples[0]};
  const parts=base.map((part,i)=>{
    const column=groups.map(g=>g[i]);
    if(column.every(v=>/^\d+$/.test(v))){const lens=[...new Set(column.map(v=>v.length))];return lens.length===1?`\\d{${lens[0]}}`:`\\d{${Math.min(...lens)},${Math.max(...lens)}}`}
    if(column.every(v=>/^[A-Za-zÇĞİÖŞÜçğıöşü]+$/.test(v))){const lens=[...new Set(column.map(v=>v.length))];return lens.length===1?`[A-Za-zÇĞİÖŞÜçğıöşü]{${lens[0]}}`:`[A-Za-zÇĞİÖŞÜçğıöşü]{${Math.min(...lens)},${Math.max(...lens)}}`}
    return escapeRe(part);
  });
  return {source:`(?<![A-Za-z0-9])${parts.join("")}(?![A-Za-z0-9])`,label:parts.join("")};
}
function inferPricePattern(examples){
  if(!examples.length)return {source:DEFAULT_PRICE_SOURCE,label:"TL / ₺ otomatik"};
  const patterns=[];
  for(const example of examples){
    const hasPrefix=/^₺\s*/u.test(example),hasSuffix=/\s*(?:TL|₺)$/iu.test(example);
    const number=example.replace(/^₺\s*/u,"").replace(/\s*(?:TL|₺)$/iu,"").trim();
    let numeric;
    if(/^\d{1,3}(?:\.\d{3})*,\d{2,3}$/.test(number))numeric=String.raw`\d{1,3}(?:\.\d{3})*,\d{2,3}`;
    else if(/^\d{1,3}(?:\.\d{3})+$/.test(number))numeric=String.raw`\d{1,3}(?:\.\d{3})+`;
    else if(/^\d+,\d{2,3}$/.test(number))numeric=String.raw`\d+,\d{2,3}`;
    else continue;
    if(hasPrefix)patterns.push(String.raw`₺\s*${numeric}`);
    else if(hasSuffix)patterns.push(String.raw`${numeric}\s*(?:TL|₺)`);
    else if(number.includes(","))patterns.push(numeric);
  }
  if(!patterns.length)return {source:DEFAULT_PRICE_SOURCE,label:"TL / ₺ otomatik"};
  return {source:String.raw`(?<![\d.,])(?:${patterns.join("|")})(?![\d.,])`,label:examples.join(" · ")};
}
function updatePattern(){state.pattern=inferPattern(cleanExamples())||state.profilePattern?.stock||null;state.pricePattern=cleanPriceExamples().length?inferPricePattern(cleanPriceExamples()):(state.profilePattern?.price||inferPricePattern([]));els.startButton.disabled=!(state.file&&state.pattern&&!state.running)}
function formatBytes(n){ if(n<1024*1024)return `${(n/1024).toFixed(0)} KB`; return `${(n/1024/1024).toFixed(1)} MB`; }
function setFile(file){ if(!file)return; if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf")){toast("Lütfen bir PDF dosyası seçin.");return} if(state.objectUrl)URL.revokeObjectURL(state.objectUrl); state.file=file;state.objectUrl=URL.createObjectURL(file);els.fileName.textContent=file.name;els.fileSize.textContent=formatBytes(file.size);els.filePill.hidden=false;els.dropTitle.textContent="PDF hazır";updatePattern(); }
function toast(message){els.toast.textContent=message;els.toast.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>els.toast.classList.remove("show"),2600)}

els.dropzone.addEventListener("click",()=>els.pdfInput.click());
els.pdfInput.addEventListener("change",e=>setFile(e.target.files[0]));
["dragenter","dragover"].forEach(type=>els.dropzone.addEventListener(type,e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect="copy";els.dropzone.classList.add("dragging")}));
["dragleave","drop"].forEach(type=>els.dropzone.addEventListener(type,e=>{e.preventDefault();e.stopPropagation();els.dropzone.classList.remove("dragging")}));
els.dropzone.addEventListener("drop",e=>{const files=Array.from(e.dataTransfer?.files||[]);const pdf=files.find(f=>f.type==="application/pdf"||f.name.toLowerCase().endsWith(".pdf"));if(pdf)setFile(pdf);else toast("Bırakılan dosya PDF değil.")});
document.addEventListener("dragover",e=>{if(Array.from(e.dataTransfer?.types||[]).includes("Files"))e.preventDefault()});
document.addEventListener("drop",e=>{if(Array.from(e.dataTransfer?.types||[]).includes("Files"))e.preventDefault()});
els.examplesInput.addEventListener("input",()=>{state.profilePattern=null;updatePattern()});els.priceExamplesInput.addEventListener("input",()=>{state.profilePattern=null;updatePattern()});els.brandInput.addEventListener("change",loadBrand);els.brandInput.addEventListener("blur",loadBrand);
els.startButton.addEventListener("click",startScan);els.cancelButton.addEventListener("click",()=>{state.cancelled=true;els.cancelButton.textContent="Durduruluyor…"});els.exportButton.addEventListener("click",choosePrices);
els.newBrandButton.addEventListener("click",()=>openWorkspace());els.changeBrandButton.addEventListener("click",showBrandPicker);
refreshBrands();

function setRunning(on){state.running=on;els.startButton.disabled=on||!(state.file&&state.pattern);els.progressBox.hidden=!on&&state.processed===0;els.statusBadge.className="status-badge "+(on?"running":state.processed?"done":"");els.statusBadge.querySelector("span").textContent=on?"Taranıyor":state.processed?"Tamamlandı":"Hazır";els.cancelButton.textContent="Taramayı durdur"}
function updateProgress(){els.pageProgress.textContent=`${state.processed} / ${state.total} sayfa tarandı`;els.foundProgress.textContent=`${state.results.size} kayıt bulundu`;els.progressBar.style.width=state.total?`${state.processed/state.total*100}%`:"0%";els.exportButton.disabled=!state.results.size}

function linesFromItems(items){
  const raw=items.filter(i=>i.str?.trim()).map(i=>({text:i.str.trim(),x:i.transform[4],y:i.transform[5],w:i.width||0,h:Math.abs(i.height||i.transform[3]||10)})).sort((a,b)=>Math.abs(b.y-a.y)>3?b.y-a.y:a.x-b.x);
  const lines=[];
  for(const item of raw){let line=lines.find(l=>Math.abs(l.y-item.y)<=Math.max(2,Math.min(5,item.h*.4)));if(!line){line={y:item.y,items:[]};lines.push(line)}line.items.push(item)}
  return lines.map(line=>{line.items.sort((a,b)=>a.x-b.x);let text="",segments=[],prev=null;for(const it of line.items){const gap=prev?it.x-(prev.x+prev.w):0;const sep=prev&&gap>Math.max(2,Math.min(8,it.h*.35))?" ":"";text+=sep;const start=text.length;text+=it.text;segments.push({start,end:text.length,...it});prev=it}return{text,y:line.y,segments}});
}
function bboxFor(line,start,end){const segs=line.segments.filter(s=>s.end>start&&s.start<end);if(!segs.length)return{x:0,y:line.y,w:0,h:10};const minX=Math.min(...segs.map(s=>s.x)),maxX=Math.max(...segs.map(s=>s.x+s.w));return{x:minX,y:line.y,w:maxX-minX,h:Math.max(...segs.map(s=>s.h))}}
function matchesOnLines(lines,regex){const out=[];for(let lineIndex=0;lineIndex<lines.length;lineIndex++){const line=lines[lineIndex];regex.lastIndex=0;let m;while((m=regex.exec(line.text))){out.push({from:m.index,text:m[0].trim().replace(/\s+/g," "),lineIndex,...bboxFor(line,m.index,m.index+m[0].length)});if(!m[0].length)regex.lastIndex++}}return out}
function median(values){if(!values.length)return 28;const sorted=[...values].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2}
function moneyKey(value){return String(value||"").replace(/\s+/g,"").replace(/TL/giu,"₺")}
async function learnNameLayout(pdf){
  const anchorRe=new RegExp(state.pattern.source,"giu"),wantedPrice=moneyKey(cleanPriceExamples()[0]),workers=Math.min(6,pdf.numPages);let cursor=1,found=null;
  await Promise.all(Array.from({length:workers},async()=>{
    while(!found&&!state.cancelled){
      const pageNumber=cursor++;if(pageNumber>pdf.numPages)return;
      const page=await pdf.getPage(pageNumber),content=await page.getTextContent({disableNormalization:false});let lines=linesFromItems(content.items);if(!lines.length)lines=await ocrPage(page);page.cleanup();
      const anchors=matchesOnLines(lines,anchorRe);if(!anchors.length)continue;
      const prices=matchesOnLines(lines,new RegExp(state.pricePattern.source,"giu"));
      for(const anchor of anchors){
        const rightPrices=prices.filter(p=>p.x>anchor.x+anchor.w+3),exact=rightPrices.filter(p=>!wantedPrice||moneyKey(p.text)===wantedPrice),pool=exact.length?exact:rightPrices;
        const price=[...pool].sort((a,b)=>(Math.abs(a.y-anchor.y)*8+Math.max(0,a.x-anchor.x))-(Math.abs(b.y-anchor.y)*8+Math.max(0,b.x-anchor.x)))[0];
        if(price){found={nameX:anchor.x,nameRight:price.x-5,priceX:price.x,page:pageNumber,tolerance:Math.max(12,Math.min(28,(price.x-anchor.x)*.12))};return}
      }
    }
  }));
  state.nameLayout=found;return found;
}
function mergeNameParts(parts){
  const merged=[];
  for(const part of parts){const last=merged[merged.length-1];if(!last)merged.push(part);else if(last===part||last.startsWith(part+" "))continue;else if(part.startsWith(last+" "))merged[merged.length-1]=part;else merged.push(part)}
  return merged.join(" ").replace(/\s+/g," ").trim();
}
function priceColumns(prices){
  const columns=[];
  for(const price of [...prices].sort((a,b)=>a.x-b.x)){let column=columns.find(c=>Math.abs(c.x-price.x)<=14);if(!column){column={x:price.x,items:[]};columns.push(column)}column.items.push(price);column.x=column.items.reduce((sum,item)=>sum+item.x,0)/column.items.length}
  return columns.sort((a,b)=>a.x-b.x);
}
function rowsForPriceColumn(lines,column,leftLimit){
  const ordered=[...column.items].sort((a,b)=>b.y-a.y),gaps=[];
  for(let i=1;i<ordered.length;i++){const gap=ordered[i-1].y-ordered[i].y;if(gap>3)gaps.push(gap)}
  const fallbackHalf=Math.max(9,Math.min(38,median(gaps)/2)),rightLimit=column.x-4;
  const rows=ordered.map((price,index)=>{
    const above=ordered[index-1],below=ordered[index+1],high=above?(above.y+price.y)/2:price.y+fallbackHalf,low=below?(below.y+price.y)/2:price.y-fallbackHalf;
    const parts=[];
    for(const line of lines.filter(l=>l.y<=high&&l.y>low).sort((a,b)=>b.y-a.y)){
      const text=line.segments.filter(s=>s.x+s.w>leftLimit&&s.x<rightLimit).sort((a,b)=>a.x-b.x).map(s=>s.text.trim()).filter(Boolean).join(" ").replace(/\s+/g," ").trim();
      if(text&&!parts.includes(text))parts.push(text);
    }
    return {code:mergeNameParts(parts),price:price.text,extras:price.extras,matchScore:0};
  }).filter(row=>row.code&&/[A-Za-zÇĞİÖŞÜçğıöşü]/u.test(row.code)&&!/[₺]|\bTL\b/iu.test(row.code)&&!/^model\s*(?:isim|adı)$/iu.test(row.code));
  return rows.length/Math.max(1,ordered.length)>=.55?rows:[];
}
function extractNameRows(lines,prices){
  if(!prices.length)return[];
  const columns=priceColumns(prices),dense=columns.filter(c=>c.items.length>=2),usable=dense.length?dense:columns.filter(c=>c.items.length===1&&prices.length<=4),rows=[];
  for(const column of usable){const previous=columns.filter(c=>c.x<column.x).at(-1),leftLimit=previous?previous.x+Math.max(...previous.items.map(p=>p.w||0))+5:0;rows.push(...rowsForPriceColumn(lines,column,leftLimit))}
  const unique=new Map();for(const row of rows){const key=row.code.toLocaleLowerCase("tr-TR");if(!unique.has(key))unique.set(key,row)}return [...unique.values()];
}
async function matchCandidates(codes,prices){
  if(!codes.length)return[];
  try{const data=await apiJson("./api/match.php",{method:"POST",body:JSON.stringify({codes,prices,layoutModels:state.layoutModels.slice(-8)})});if(data.learnedModel){state.layoutModels.push(data.learnedModel);if(state.layoutModels.length>24)state.layoutModels.shift()}return Array.isArray(data.rows)?data.rows:[]}
  catch(error){console.warn("Eşleştirme servisi kullanılamadı",error);return codes.map(c=>({code:c.text,price:"",matchScore:null}))}
}
async function loadTesseract(){if(window.Tesseract)return window.Tesseract;if(state.tesseractReady)return null;state.tesseractReady=true;await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";s.onload=resolve;s.onerror=reject;document.head.appendChild(s)});return window.Tesseract}
async function ocrPage(page){
  try{const viewport=page.getViewport({scale:1.5});const canvas=document.createElement("canvas");canvas.width=viewport.width;canvas.height=viewport.height;const ctx=canvas.getContext("2d",{alpha:false});await page.render({canvasContext:ctx,viewport}).promise;const T=await loadTesseract();if(!T)return[];const {data}=await T.recognize(canvas,"eng");const words=data.words||[];return linesFromItems(words.map(w=>({str:w.text,transform:[1,0,0,1,w.bbox.x0,viewport.height-w.bbox.y1],width:w.bbox.x1-w.bbox.x0,height:w.bbox.y1-w.bbox.y0})));}catch(err){console.warn("OCR atlandı",err);return[]}
}
function applyBrandPriority(){if(state.brandSlug!=="electrolux")return;const pnc=/^9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}$/;const pncRows=[...state.results.values()].filter(row=>pnc.test(row.code));if(!pncRows.length)return;state.results=new Map(pncRows.map(row=>[row.code,row]));renderResults()}
function renderResults(){
  const rows=[...state.results.values()];if(!rows.length)return;const frag=document.createDocumentFragment();for(const row of rows){const tr=document.createElement("tr");const code=document.createElement("td");code.className="code-cell";code.textContent=row.code;const price=document.createElement("td");price.className="price-cell";price.contentEditable="true";price.spellcheck=false;price.textContent=row.price;price.dataset.review=String(!row.price);price.setAttribute("aria-label",`${row.code} fiyatı`);price.addEventListener("input",()=>{row.price=price.textContent.trim();row.manual=true;row.review=!row.price;price.dataset.review=String(row.review)});const page=document.createElement("td");page.className="page-col";page.textContent=row.page;tr.append(code,price,page);frag.appendChild(tr)}els.resultBody.replaceChildren(frag);updateProgress()}

async function startScan(){
  if(!pdfjsLib){toast("PDF motoru yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.");return}if(!state.file||!state.pattern||state.running)return;await saveProfile();state.cancelled=false;state.results.clear();state.layoutModels=[];state.nameLayout=null;state.processed=0;state.total=0;els.resultBody.innerHTML='<tr class="empty-row"><td colspan="3"><span class="empty-icon" aria-hidden="true">⌁</span><strong>PDF hazırlanıyor</strong><small>İlk sonuçlar kısa süre içinde burada görünecek.</small></td></tr>';setRunning(true);updateProgress();
  try{
    const task=pdfjsLib.getDocument({url:state.objectUrl,isEvalSupported:false,rangeChunkSize:65536,disableAutoFetch:true,disableStream:false,verbosity:0});const pdf=await task.promise;state.total=pdf.numPages;updateProgress();
    const chunkSize=20, concurrency=Math.min(6,Math.max(4,navigator.hardwareConcurrency?Math.floor(navigator.hardwareConcurrency/2):4));
    for(let start=1;start<=state.total&&!state.cancelled;start+=chunkSize){const end=Math.min(start+chunkSize-1,state.total);let cursor=start;const workers=Array.from({length:Math.min(concurrency,end-start+1)},async()=>{while(!state.cancelled){const pageNo=cursor++;if(pageNo>end)return;try{addResults(await analyzePage(pdf,pageNo))}catch(err){console.warn(`Sayfa ${pageNo} atlandı`,err)}finally{state.processed++;updateProgress();await new Promise(r=>requestAnimationFrame(r))}}});await Promise.all(workers)}
    await pdf.destroy();if(!state.cancelled)applyBrandPriority();if(state.cancelled){els.statusBadge.querySelector("span").textContent="Durduruldu";toast("Tarama durduruldu. Bulunan sonuçları dışa aktarabilirsiniz.")}else{toast(`${state.results.size} kayıt bulundu.`)}
  }catch(err){console.error(err);toast("PDF okunamadı. Dosyanın bozuk veya parola korumalı olmadığını kontrol edin.");els.statusBadge.querySelector("span").textContent="Hata"}
  finally{setRunning(false);updateProgress()}
}

function xmlEscape(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function choosePrices(){
  if(!state.results.size)return;
  const options=new Map();
  for(const row of state.results.values()){
    for(const [name,value] of Object.entries(row.extras||{})){
      if(!options.has(name))options.set(name,{count:0,sample:value});
      options.get(name).count++;
    }
  }
  if(!options.size)return exportExcel();
  const dialog=$("priceDialog"),box=$("priceOptions");
  box.replaceChildren();
  for(const [name,info] of options){
    const label=document.createElement("label"),check=document.createElement("input");
    check.type="checkbox";check.name="extra";check.value=name;
    const title=document.createElement("span"),note=document.createElement("small");
    title.textContent=name;note.textContent=info.count+" ürün · "+info.sample;
    label.append(check,title,note);box.append(label);
  }
  $("priceForm").onsubmit=e=>{
    e.preventDefault();
    const selected=new FormData(e.currentTarget).getAll("extra");
    dialog.close();exportExcel(selected);
  };
  $("priceCancel").onclick=()=>dialog.close();
  dialog.showModal();
}
function exportExcel(selected=[]){
  if(!state.results.size)return;
  const data=[...state.results.values()],flagged=data.some(r=>!r.price);
  const headers=["Stok Kodu / Model İsmi","Liste Fiyatı",...selected];
  if(flagged)headers.push("Kontrol");
  const cells=values=>values.map(value=>'<Cell><Data ss:Type="String">'+xmlEscape(value)+'</Data></Cell>').join("");
  const rows=data.map(r=>{
    const values=[r.code,r.price,...selected.map(k=>r.extras?.[k]||"")];
    if(flagged)values.push(r.price?"":"Kontrol et · Sayfa "+r.page);
    return "<Row>"+cells(values)+"</Row>";
  }).join("");
  const xml='<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="Stok ve Fiyat"><Table><Column ss:Width="220"/>'+'<Column ss:Width="145"/>'.repeat(headers.length-1)+'<Row ss:StyleID="Header">'+cells(headers)+'</Row>'+rows+'</Table></Worksheet></Workbook>';
  const blob=new Blob(["\ufeff",xml],{type:"application/vnd.ms-excel;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);const brand=els.brandInput.value.trim().replace(/[^\p{L}\p{N}-]+/gu,"-").replace(/^-|-$/g,"")||"katalog";a.download=`${brand}-stok-fiyat.xls`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);toast("Excel dosyası hazırlandı.")
}

function registerWebMCP(){const context=document.modelContext;if(!context?.registerTool)return;const controller=new AbortController();const report=e=>console.warn("WebMCP",e);try{void Promise.resolve(context.registerTool({name:"configure_extraction",title:"Çıkarma ayarlarını yapılandır",description:"Marka, stok kodu ve isteğe bağlı fiyat örneklerini görünür forma yazar; PDF seçimini kullanıcı yapar.",inputSchema:{type:"object",properties:{brand:{type:"string"},examples:{type:"array",items:{type:"string"},minItems:1},priceExamples:{type:"array",items:{type:"string"}}},required:["examples"],additionalProperties:false},annotations:{readOnlyHint:false,untrustedContentHint:false},execute(input){if(!input||!Array.isArray(input.examples)||!input.examples.length||input.examples.some(x=>typeof x!=="string"||!x.trim()))throw new Error("En az bir geçerli stok kodu örneği gerekir.");els.brandInput.value=typeof input.brand==="string"?input.brand:"";els.examplesInput.value=input.examples.map(x=>x.trim()).join("\n");els.priceExamplesInput.value=Array.isArray(input.priceExamples)?input.priceExamples.filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim()).join("\n"):"";updatePattern();return{configured:true,pattern:state.pattern?.label||null,pricePattern:state.pricePattern?.label||null,fileRequired:!state.file}}},{signal:controller.signal})).catch(report);void Promise.resolve(context.registerTool({name:"get_extraction_status",title:"Tarama durumunu oku",description:"Devam eden PDF taramasının sayfa ve sonuç durumunu döndürür.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},execute(){return{running:state.running,processedPages:state.processed,totalPages:state.total,resultCount:state.results.size}}},{signal:controller.signal})).catch(report)}catch(e){report(e)}}
registerWebMCP();updatePattern();

let syncingBrands=false;
async function syncBrandStatus(){
  if(document.hidden||syncingBrands||state.running)return;
  syncingBrands=true;
  try{
    const data=await apiJson('./api/brands.php');
    if(!Array.isArray(data.brands)||state.running)return;
    const next=data.brands.sort((a,b)=>a.name.localeCompare(b.name,'tr'));
    if(JSON.stringify(next)!==JSON.stringify(state.brands)){
      state.brands=next;
      els.brandList.replaceChildren(...next.map(x=>Object.assign(document.createElement('option'),{value:x.name})));
      renderBrandCards(next);
    }
    if(els.brandPicker.hidden&&state.profilePattern&&els.examplesInput.readOnly&&
       next.some(b=>b.slug===state.brandSlug&&b.status==='approved')){
      els.brandHint.textContent='Kayıtlı marka bilgileri otomatik yüklendi ve değiştirilemez.';
    }
  }catch(error){console.warn('Marka durumları yenilenemedi',error)}
  finally{syncingBrands=false}
}
window.addEventListener('focus',syncBrandStatus);
document.addEventListener('visibilitychange',syncBrandStatus);
setInterval(syncBrandStatus,15000);
