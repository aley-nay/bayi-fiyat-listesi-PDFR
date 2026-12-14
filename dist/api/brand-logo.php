<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
$pdo=db();$id=(int)($_GET['id']??0);
if($id<1)respond(['error'=>'Geçersiz marka.'],422);

if($_SERVER['REQUEST_METHOD']==='GET'){
    $q=$pdo->prepare('SELECT logo_data,logo_mime FROM brands WHERE id=? LIMIT 1');$q->execute([$id]);$row=$q->fetch();
    if(!$row||$row['logo_data']===null)respond(['error'=>'Logo bulunamadı.'],404);
    header('Content-Type: '.$row['logo_mime']);header('Cache-Control: public, max-age=86400');echo $row['logo_data'];exit;
}
if($_SERVER['REQUEST_METHOD']!=='PUT')respond(['error'=>'Desteklenmeyen yöntem.'],405);
require_admin();$input=request_json();$mime=(string)($input['mime']??'');$encoded=(string)($input['data']??'');
if(!in_array($mime,['image/png','image/jpeg','image/webp'],true))respond(['error'=>'PNG, JPG veya WebP logo yükleyin.'],422);
$binary=base64_decode($encoded,true);if($binary===false||strlen($binary)>400000)respond(['error'=>'Logo en fazla 400 KB olabilir.'],422);
$q=$pdo->prepare('UPDATE brands SET logo_data=?,logo_mime=?,logo_updated_at=CURRENT_TIMESTAMP WHERE id=?');$q->bindValue(1,$binary,PDO::PARAM_LOB);$q->bindValue(2,$mime);$q->bindValue(3,$id,PDO::PARAM_INT);$q->execute();
respond(['updated'=>$q->rowCount()>0]);
