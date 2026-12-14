function listPriceCandidates(lines,prices,codes){
  const fold=s=>s.toLocaleLowerCase("tr-TR").replace(/ı/g,"i").normalize("NFD").replace(/\p{M}/gu,"");
  const kind=s=>{
    const t=fold(s);
    const term=t.match(/(\d{1,2})\s*(?:ay|taksit)/);
    if(term||/taksit|aylik/.test(t)){
      const n=term?term[1]+' ':''; 
      return n+(term&&term[0].includes('ay')?'Ay':'Taksit')+(/toplam/.test(t)?' Toplamı':/pesinat/.test(t)?' Peşinatı':/aylik|tutar/.test(t)?' Tutarı':'');
    }
    if(/pesinat/.test(t))return 'Peşinat';
    if(/pesin/.test(t))return 'Peşin Fiyat';
    if(/kampanya|promosyon/.test(t))return 'Kampanya Fiyatı';
    if(/indirim|iskonto/.test(t))return 'İndirimli Fiyat';
    if(/bayi/.test(t))return 'Bayi Fiyatı';
    if(/net fiyat/.test(t))return 'Net Fiyat';
    if(/avantaj|ozel fiyat/.test(t))return 'Özel Fiyat';
    if(/\bliste\b|list price|tavsiye edilen (?:perakende )?satis|tuketici tavsiye|\b(?:tavsiye edilen fiyat|tavsiye edilen perakende fiyat|tpsf|tesf)\b/.test(t))return 'Liste Fiyatı';
    if(/toplam/.test(t))return 'Toplam Fiyat';
    return '';
  };
  const headers=[];
  for(const [i,l] of lines.entries()){
    if(prices.some(p=>p.lineIndex===i)||codes.some(c=>c.lineIndex===i))continue;
    for(const s of l.segments){
      const prev=l.segments[l.segments.indexOf(s)-1];
      const k=kind(prev&&/^\+?\d{1,2}$/.test(prev.text)&&s.x-prev.x-prev.w<12?prev.text+' '+s.text:s.text);
      if(k && s.w<180)headers.push({x:s.x+s.w/2,y:l.y,k});
    }
  }
  const center=p=>p.x+p.w/2;
  for(const p of prices){
    const row=lines[p.lineIndex],start=p.from;
    const previous=prices.filter(q=>q.lineIndex===p.lineIndex&&q.from<start).at(-1);
    const prefix=row.text.slice(previous?previous.from+previous.text.length:0,start).slice(-65);
    p.label=kind(prefix);p.rank=p.label==="Liste Fiyatı"?1:p.label?-1:0;
    if(p.rank)continue;
    const group=prices.filter(q=>q.lineIndex===p.lineIndex);
    const hits=headers.filter(h=>h.y>p.y && !group.some(q=>q!==p&&Math.abs(center(q)-h.x)<=Math.abs(center(p)-h.x))&&Math.abs(center(p)-h.x)<=Math.max(32,p.w*.75))
      .sort((a,b)=>a.y-b.y||Math.abs(a.x-center(p))-Math.abs(b.x-center(p)));
    p.label=hits[0]?.k||'';
    p.rank=p.label==="Liste Fiyatı"?1:p.label?-1:0;
  }
  const chosen=[],review=new Set();
  const groups=new Map();
  for(const p of prices){
    const same=codes.filter(c=>c.lineIndex===p.lineIndex);
    const owner=same.filter(c=>c.x<=p.x).at(-1)||same[0];
    const key=codes.length===1?codes[0]:owner||p.lineIndex;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(p);
  }
  for(const [key,group] of groups){
    const list=group.filter(p=>p.rank===1);
    const extras={};
    const counts=new Map();
    for(const [i,p] of group.entries()){
      if(p.rank===1||(!p.label&&group.length===1))continue;
      const label=p.label||('Tanımsız fiyat '+(i+1));
      const n=(counts.get(label)||0)+1;counts.set(label,n);
      extras[n===1?label:label+' ('+n+')']=p.text;
    }
    for(const p of group)p.extras=extras;
    if(typeof key==='object')key.extras=extras;
    const safe=list.length?list:group.length===1&&group[0].rank===0?group:[];
    if(safe.length&&new Set(safe.map(p=>p.text)).size===1)chosen.push(safe[0]);
    else {review.add(key);if(!codes.length)chosen.push({...group[0],text:"",extras})}
  }
  return {chosen,review};
}
async function analyzePage(pdf,pageNumber){
  const page=await pdf.getPage(pageNumber);
  const content=await page.getTextContent({disableNormalization:false});
  let lines=linesFromItems(content.items);
  if(!lines.length)lines=await ocrPage(page);
  page.cleanup();
  const prices=matchesOnLines(lines,new RegExp(state.pricePattern.source,"giu"));
  const names=isNamePattern(state.pattern);
  let source=state.pattern.source;
  if(state.brandSlug==="siemens")source=String.raw`(?<![A-Z0-9])[A-Z]{2,3}\s+\d{2}\s+[A-Z]{2,4}\s+\d{1,2}(?:\s+[A-Z])?(?![A-Z0-9])|`+source;
  if(state.brandSlug==="vestel")source=String.raw`(?<![A-Z0-9])RETRO\s+FD\d{4,6}(?:\s+(?:BEJ|SİYAH|SIYAH|BEYAZ|KIRMIZI|MAVİ|YEŞİL|PEMBE|KREM|GRİ|TURUNCU|BORDO))?(?![A-Z0-9])|`+source;
  const codes=names?[]:matchesOnLines(lines,new RegExp(source,"gu"));
  const {chosen,review}=listPriceCandidates(lines,prices,codes);
  if(names){
    const masked=lines.map(l=>({...l,segments:l.segments.filter(s=>!prices.some(p=>p.y===l.y&&p.x===s.x))}));
    return extractNameRows(masked,chosen).map(r=>({...r,page:pageNumber,review:!r.price}));
  }
  const pending=c=>({code:c.text,price:"",review:true,page:pageNumber});
  const rows=[],rest=[],unused=new Set(chosen);
  for(const c of codes){
    if(review.has(c)&&!(codes.length===1&&chosen.some(p=>p.rank===1))){rows.push(pending(c));continue}
    const same=chosen.filter(p=>p.lineIndex===c.lineIndex);
    if(codes.length===1&&prices.length>1){rest.push(c);continue}
    if(same.length===1&&codes.filter(q=>q.lineIndex===c.lineIndex).length===1){
      const p=same[0];unused.delete(p);
      rows.push({code:c.text,price:p.text,explicit:p.rank===1,page:pageNumber,matchScore:0});
    }else rest.push(c);
  }
  const left=[...unused];
  if(rest.length===1&&codes.length===1){
    const list=left.filter(p=>p.rank===1);
    const p=list.length===1?list[0]:prices.length===1?left[0]:null;
    rows.push(p?{code:rest[0].text,price:p.text,explicit:p.rank===1,page:pageNumber}:pending(rest[0]));
  }else if(rest.length){
    const eligible=left.filter(p=>p.rank===1);
    const pool=eligible.length?eligible:left.length<=rest.length&&!review.size?left:[];
    const matches=await matchCandidates(rest,pool);
    for(const r of matches)rows.push({...r,page:pageNumber,explicit:!!r.price&&!!eligible.length,review:!r.price});
  }
  const byCode=new Map(codes.map(c=>[c.text,c.extras]));
  for(const row of rows)row.extras=byCode.get(row.code)||{};
  return rows;
}
function addResults(rows){
  for(const row of rows){
    const old=state.results.get(row.code);
    if(old){
      const merged={...old.extras};
      for(const [key,value] of Object.entries(row.extras||{})){
        merged[key]=key in merged&&merged[key]!==value?"Kontrol et":value;
      }
      row.extras=old.extras=merged;
    }
    if(old?.manual)continue;
    if(!old||(!old.price&&!old.conflict&&row.price)||(row.explicit&&!old.explicit)){
      state.results.set(row.code,row);
    }else if(old.price&&row.price&&!!row.explicit===!!old.explicit&&old.price!==row.price){
      state.results.set(row.code,{...old,price:"",review:true,conflict:true});
    }
  }
  if(rows.length)renderResults();
}

