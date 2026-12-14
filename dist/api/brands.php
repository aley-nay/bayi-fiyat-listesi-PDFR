<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
$pdo=db();$clientId=client_id();

if($_SERVER['REQUEST_METHOD']==='GET'){
    $q=$pdo->prepare("SELECT id,name,slug,status,stock_pattern_source,stock_pattern_label,price_pattern_source,price_pattern_label,example_count,logo_updated_at,updated_at FROM brands WHERE status='approved' OR created_by=? ORDER BY status='approved' DESC,name ASC");
    $q->execute([$clientId]);
    $brands=array_map(static fn($r)=>[
        'id'=>(int)$r['id'],'name'=>$r['name'],'slug'=>$r['slug'],'status'=>$r['status'],
        'stockPattern'=>['source'=>$r['stock_pattern_source'],'label'=>$r['stock_pattern_label']],
        'pricePattern'=>['source'=>$r['price_pattern_source'],'label'=>$r['price_pattern_label']],
        'exampleCount'=>(int)$r['example_count'],'logoUpdatedAt'=>$r['logo_updated_at'],'updatedAt'=>$r['updated_at']
    ],$q->fetchAll());
    respond(['brands'=>$brands]);
}
if($_SERVER['REQUEST_METHOD']!=='POST')respond(['error'=>'Desteklenmeyen yöntem.'],405);
$i=request_json();$name=trim((string)($i['name']??''));$stock=is_array($i['stockPattern']??null)?$i['stockPattern']:[];$price=is_array($i['pricePattern']??null)?$i['pricePattern']:[];
$ss=trim((string)($stock['source']??''));$sl=trim((string)($stock['label']??''));$ps=trim((string)($price['source']??''));$pl=trim((string)($price['label']??''));$count=max(1,min(50,(int)($i['exampleCount']??1)));
if($name===''||strlen($name)>240||$ss===''||strlen($ss)>1000||strlen($ps)>1000)respond(['error'=>'Marka veya desen bilgisi geçersiz.'],422);
$slug=slugify($name);if($slug==='')respond(['error'=>'Geçerli bir marka adı girin.'],422);
$q=$pdo->prepare("SELECT id FROM brands WHERE slug=? AND status='approved' LIMIT 1");$q->execute([$slug]);
if($r=$q->fetch())respond(['saved'=>true,'id'=>(int)$r['id'],'status'=>'approved']);
$q=$pdo->prepare("SELECT id FROM brands WHERE slug=? AND created_by=? AND status='pending' LIMIT 1");$q->execute([$slug,$clientId]);
if($r=$q->fetch()){
    $u=$pdo->prepare("UPDATE brands SET name=?,stock_pattern_source=?,stock_pattern_label=?,price_pattern_source=?,price_pattern_label=?,example_count=?,updated_at=CURRENT_TIMESTAMP WHERE id=?");
    $u->execute([$name,$ss,$sl,$ps,$pl,$count,$r['id']]);respond(['saved'=>true,'id'=>(int)$r['id'],'status'=>'pending']);
}
$q=$pdo->prepare("INSERT INTO brands(name,slug,status,created_by,stock_pattern_source,stock_pattern_label,price_pattern_source,price_pattern_label,example_count) VALUES(?,?,'pending',?,?,?,?,?,?)");
$q->execute([$name,$slug,$clientId,$ss,$sl,$ps,$pl,$count]);respond(['saved'=>true,'id'=>(int)$pdo->lastInsertId(),'status'=>'pending'],201);
