const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, "stokfiyat.sqlite"));
db.exec(`CREATE TABLE IF NOT EXISTS brands(
  id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,slug TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_by TEXT NOT NULL,
  stock_pattern_source TEXT NOT NULL,stock_pattern_label TEXT NOT NULL,price_pattern_source TEXT NOT NULL,price_pattern_label TEXT NOT NULL,
  example_count INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
const brandColumns=new Set(db.prepare("PRAGMA table_info(brands)").all().map(column=>column.name));
if(!brandColumns.has("logo_data"))db.exec("ALTER TABLE brands ADD COLUMN logo_data BLOB");
if(!brandColumns.has("logo_mime"))db.exec("ALTER TABLE brands ADD COLUMN logo_mime TEXT");
if(!brandColumns.has("logo_updated_at"))db.exec("ALTER TABLE brands ADD COLUMN logo_updated_at TEXT");

// Yönetici anahtarı her kurulumda ayrı tutulur.
const keyPath = path.join(dataDir, "yonetici-anahtari.txt");
function getAdminToken() {
  if (process.env.STOKFIYAT_ADMIN_TOKEN?.trim()) return process.env.STOKFIYAT_ADMIN_TOKEN.trim();
  if (!fs.existsSync(keyPath)) {
    fs.writeFileSync(keyPath, crypto.randomBytes(24).toString("hex"), {flag:"wx", mode:0o600});
  }
  const key = fs.readFileSync(keyPath, "utf8").trim();
  if (!key) throw Error("Yönetici anahtarı boş.");
  return key;
}
const adminToken = getAdminToken();

// Kurulum tamamlandıktan sonra kullanıcı değişikliklerine dokunma.
if (db.prepare("PRAGMA user_version").get().user_version === 0) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const add = db.prepare(`INSERT INTO brands
      (name,slug,status,created_by,stock_pattern_source,stock_pattern_label,
       price_pattern_source,price_pattern_label,example_count,logo_data,logo_mime,logo_updated_at)
      SELECT ?,?,'approved','builtin',?,?,?,?,?,?,?,CURRENT_TIMESTAMP
      WHERE NOT EXISTS (SELECT 1 FROM brands WHERE slug=? AND status='approved')`);
    for (const item of require("./markalar/kurallar.json")) {
      const logo = fs.readFileSync(path.join(__dirname, "markalar", item.logo));
      add.run(item.name,item.slug,item.stock_pattern_source,item.stock_pattern_label,
        item.price_pattern_source,item.price_pattern_label,item.example_count,logo,item.logo_mime,item.slug);
    }
    db.exec("PRAGMA user_version=1; COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function json(response,status,payload,headers={}){response.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers});response.end(JSON.stringify(payload))}
function cookie(request){const raw=request.headers.cookie||"";const found=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith("sf_client="));return found?.slice(10)||""}
function clientId(request){const current=cookie(request);if(/^[a-f0-9]{32}$/.test(current))return{value:current,header:null};const value=crypto.randomBytes(16).toString("hex");return{value,header:`sf_client=${value}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`}}
function slugify(value){return String(value).trim().toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g,c=>({ç:"c",ğ:"g",ı:"i",ö:"o",ş:"s",ü:"u"})[c]).replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")}
async function body(request){const parts=[];let size=0;for await(const part of request){size+=part.length;if(size>1048576)throw new Error("İstek çok büyük.");parts.push(part)}return JSON.parse(Buffer.concat(parts).toString("utf8")||"{}")}

function candidateEdges(codes,prices){const out=[];for(let ci=0;ci<codes.length;ci++)for(let pi=0;pi<prices.length;pi++){const c=codes[ci],p=prices[pi],vx=(+p.x+(+p.w||0)/2)-(+c.x+(+c.w||0)/2),vy=+p.y-(+c.y);if(Math.abs(vy)>190||Math.abs(vx)>520)continue;out.push({ci,pi,vx,vy,sameLine:c.lineIndex===p.lineIndex})}return out}
function greedy(edges,m){const ranked=edges.map(e=>({...e,score:Math.hypot((e.vx-m.vx)/Math.max(28,m.tolX),(e.vy-m.vy)/Math.max(10,m.tolY))+Math.hypot(e.vx,e.vy)*.002-(e.sameLine&&Math.abs(m.vy)<14?.2:0)})).sort((a,b)=>a.score-b.score),uc=new Set(),up=new Set(),picked=[];for(const e of ranked){if(e.score>2.8||uc.has(e.ci)||up.has(e.pi))continue;uc.add(e.ci);up.add(e.pi);picked.push(e)}return picked}
function match(codes,prices,models){if(!codes.length)return{rows:[],learnedModel:null};if(!prices.length)return{rows:codes.map(c=>({code:c.text,price:"",matchScore:null})),learnedModel:null};const edges=candidateEdges(codes,prices),seeds=[...edges.map(e=>({...e,learned:false})),...models.slice(-8).map(m=>({...m,learned:true}))];let best=null;for(const s of seeds){const m={vx:s.vx,vy:s.vy,tolX:Math.max(38,Math.min(105,Math.abs(s.vx)*.22+34)),tolY:Math.max(12,Math.min(42,Math.abs(s.vy)*.25+14))},picked=greedy(edges,m),support=picked.length,coverage=support/Math.max(1,Math.min(codes.length,prices.length)),error=picked.reduce((n,e)=>n+Math.hypot((e.vx-m.vx)/m.tolX,(e.vy-m.vy)/m.tolY),0),quality=support*4+coverage*3+picked.filter(e=>e.sameLine).length*.45+(s.learned?.35:0)-error-Math.hypot(s.vx,s.vy)*.001;if(!best||quality>best.quality)best={...m,picked,coverage,quality}}
  if(!best)return{rows:codes.map(c=>({code:c.text,price:"",matchScore:null})),learnedModel:null};const by=new Map(best.picked.map(e=>[e.ci,{price:prices[e.pi].text,matchScore:e.score}]));const rows=codes.map((c,n)=>({code:c.text,price:by.get(n)?.price||"",matchScore:by.get(n)?.matchScore??null}));let learnedModel=null;if(best.picked.length>=2&&best.coverage>=.5)learnedModel={vx:best.picked.reduce((n,e)=>n+e.vx,0)/best.picked.length,vy:best.picked.reduce((n,e)=>n+e.vy,0)/best.picked.length};return{rows,learnedModel}}

async function handleApi(request,response,pathname){
  if(!pathname.startsWith("/api/"))return false;
  const client=clientId(request),headers=client.header?{"Set-Cookie":client.header}:{};
  try{
    if(pathname==="/api/health.php")return json(response,200,{ok:true,storage:"sqlite-local",pdfStored:false},headers),true;
    if(pathname==="/api/brands.php"&&request.method==="GET"){
      const rows=db.prepare("SELECT * FROM brands WHERE status='approved' OR created_by=? ORDER BY status='approved' DESC,name ASC").all(client.value).map(r=>({id:r.id,name:r.name,slug:r.slug,status:r.status,stockPattern:{source:r.stock_pattern_source,label:r.stock_pattern_label},pricePattern:{source:r.price_pattern_source,label:r.price_pattern_label},exampleCount:r.example_count,logoUpdatedAt:r.logo_updated_at,updatedAt:r.updated_at}));
      json(response,200,{brands:rows},headers);return true;
    }
    if(pathname==="/api/brands.php"&&request.method==="POST"){
      const i=await body(request),name=String(i.name||"").trim(),slug=slugify(name),stock=i.stockPattern||{},price=i.pricePattern||{};if(!name||!slug||!stock.source)return json(response,422,{error:"Marka veya desen bilgisi geçersiz."},headers),true;
      const approved=db.prepare("SELECT id FROM brands WHERE slug=? AND status='approved'").get(slug);if(approved)return json(response,200,{saved:true,id:approved.id,status:"approved"},headers),true;
      const old=db.prepare("SELECT id FROM brands WHERE slug=? AND created_by=? AND status='pending'").get(slug,client.value),params=[name,String(stock.source),String(stock.label||""),String(price.source||""),String(price.label||""),Math.max(1,Math.min(50,+i.exampleCount||1))];
      if(old){db.prepare("UPDATE brands SET name=?,stock_pattern_source=?,stock_pattern_label=?,price_pattern_source=?,price_pattern_label=?,example_count=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(...params,old.id);return json(response,200,{saved:true,id:old.id,status:"pending"},headers),true}
      const result=db.prepare("INSERT INTO brands(name,slug,status,created_by,stock_pattern_source,stock_pattern_label,price_pattern_source,price_pattern_label,example_count) VALUES(?,?,'pending',?,?,?,?,?,?)").run(name,slug,client.value,String(stock.source),String(stock.label||""),String(price.source||""),String(price.label||""),Math.max(1,Math.min(50,+i.exampleCount||1)));json(response,201,{saved:true,id:Number(result.lastInsertRowid),status:"pending"},headers);return true;
    }
    if(pathname==="/api/match.php"&&request.method==="POST"){const i=await body(request),result=match(Array.isArray(i.codes)?i.codes.slice(0,500):[],Array.isArray(i.prices)?i.prices.slice(0,500):[],Array.isArray(i.layoutModels)?i.layoutModels:[]);json(response,200,{...result,stored:false},headers);return true}
    if(pathname==="/api/brand-logo.php"){
      const id=+(new URL(request.url,"http://localhost").searchParams.get("id")||0);if(id<1)return json(response,422,{error:"Geçersiz marka."},headers),true;
      if(request.method==="GET"){const row=db.prepare("SELECT logo_data,logo_mime FROM brands WHERE id=?").get(id);if(!row?.logo_data)return json(response,404,{error:"Logo bulunamadı."},headers),true;response.writeHead(200,{"Content-Type":row.logo_mime,"Cache-Control":"public, max-age=86400"});response.end(row.logo_data);return true}
      const supplied=String(request.headers.authorization||"").replace(/^Bearer\s+/i,"");const expected=adminToken;if(supplied!==expected)return json(response,401,{error:"Yetkisiz işlem."},headers),true;
      if(request.method==="PUT"){const i=await body(request),allowed=["image/png","image/jpeg","image/webp"];if(!allowed.includes(i.mime))return json(response,422,{error:"PNG, JPG veya WebP logo yükleyin."},headers),true;const binary=Buffer.from(String(i.data||""),"base64");if(!binary.length||binary.length>400000)return json(response,422,{error:"Logo en fazla 400 KB olabilir."},headers),true;const result=db.prepare("UPDATE brands SET logo_data=?,logo_mime=?,logo_updated_at=CURRENT_TIMESTAMP WHERE id=?").run(binary,i.mime,id);return json(response,200,{updated:result.changes>0},headers),true}
    }
    if(pathname==="/api/admin-brands.php"){
      const supplied=String(request.headers.authorization||"").replace(/^Bearer\s+/i,"");const expected=adminToken;if(supplied!==expected)return json(response,401,{error:"Yetkisiz işlem."},headers),true;
      if(request.method==="GET"){const rows=db.prepare("SELECT id,name,slug,status,stock_pattern_source,stock_pattern_label,price_pattern_source,price_pattern_label,logo_updated_at,created_at FROM brands ORDER BY status='pending' DESC,created_at DESC").all();return json(response,200,{brands:rows},headers),true}
      if(request.method==="PATCH"){const i=await body(request);if(!["approved","rejected"].includes(i.status))return json(response,422,{error:"Geçersiz işlem."},headers),true;if(i.status==="rejected"){const result=db.prepare("DELETE FROM brands WHERE id=?").run(+i.id);return json(response,200,{deleted:result.changes>0},headers),true}const result=db.prepare("UPDATE brands SET status='approved',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(+i.id);return json(response,200,{updated:result.changes>0},headers),true}
    }
    json(response,405,{error:"Desteklenmeyen istek."},headers);return true;
  }catch(error){console.error(error);json(response,500,{error:"Yerel API hatası."},headers);return true}
}

module.exports={handleApi};
