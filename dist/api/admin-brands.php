<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';require_admin();$pdo=db();
if($_SERVER['REQUEST_METHOD']==='GET'){
    respond(['brands'=>$pdo->query("SELECT id,name,slug,status,stock_pattern_source,stock_pattern_label,price_pattern_source,price_pattern_label,logo_updated_at,created_at FROM brands ORDER BY status='pending' DESC,created_at DESC")->fetchAll()]);
}
if($_SERVER['REQUEST_METHOD']!=='PATCH')respond(['error'=>'Desteklenmeyen yöntem.'],405);
$i=request_json();$id=(int)($i['id']??0);$status=(string)($i['status']??'');
if($id<1||!in_array($status,['approved','rejected'],true))respond(['error'=>'Geçersiz işlem.'],422);
if($status==='rejected'){$q=$pdo->prepare("DELETE FROM brands WHERE id=?");$q->execute([$id]);respond(['deleted'=>$q->rowCount()>0]);}
$q=$pdo->prepare("UPDATE brands SET status='approved',reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?");$q->execute([$id]);respond(['updated'=>$q->rowCount()>0]);
