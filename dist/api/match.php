<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
if($_SERVER['REQUEST_METHOD']!=='POST')respond(['error'=>'Desteklenmeyen yöntem.'],405);
$i=request_json();$codes=array_slice(is_array($i['codes']??null)?$i['codes']:[],0,500);$prices=array_slice(is_array($i['prices']??null)?$i['prices']:[],0,500);$models=array_slice(is_array($i['layoutModels']??null)?$i['layoutModels']:[],-8);

function candidate_edges(array $codes,array $prices):array{
    $out=[];
    foreach($codes as $ci=>$c)foreach($prices as $pi=>$p){
        $vx=((float)($p['x']??0)+(float)($p['w']??0)/2)-((float)($c['x']??0)+(float)($c['w']??0)/2);
        $vy=(float)($p['y']??0)-(float)($c['y']??0);
        if(abs($vy)>190||abs($vx)>520)continue;
        $out[]=['ci'=>$ci,'pi'=>$pi,'vx'=>$vx,'vy'=>$vy,'sameLine'=>(int)($c['lineIndex']??-1)===(int)($p['lineIndex']??-2)];
    }return$out;
}
function greedy(array $edges,array $m):array{
    foreach($edges as &$e){$e['score']=hypot(($e['vx']-$m['vx'])/max(28,$m['tolX']),($e['vy']-$m['vy'])/max(10,$m['tolY']))+hypot($e['vx'],$e['vy'])*.002-($e['sameLine']&&abs($m['vy'])<14?.2:0);}unset($e);
    usort($edges,static fn($a,$b)=>$a['score']<=>$b['score']);$uc=[];$up=[];$picked=[];
    foreach($edges as $e){if($e['score']>2.8||isset($uc[$e['ci']])||isset($up[$e['pi']]))continue;$uc[$e['ci']]=1;$up[$e['pi']]=1;$picked[]=$e;}return$picked;
}
function best_model(array $edges,array $codes,array $prices,array $models):?array{
    if(!$edges)return null;$seeds=array_map(static fn($e)=>['vx'=>$e['vx'],'vy'=>$e['vy'],'learned'=>false],$edges);
    foreach($models as $m)if(isset($m['vx'],$m['vy']))$seeds[]=['vx'=>(float)$m['vx'],'vy'=>(float)$m['vy'],'learned'=>true];$best=null;
    foreach($seeds as $s){$m=['vx'=>$s['vx'],'vy'=>$s['vy'],'tolX'=>max(38,min(105,abs($s['vx'])*.22+34)),'tolY'=>max(12,min(42,abs($s['vy'])*.25+14))];$picked=greedy($edges,$m);$support=count($picked);$error=0;$same=0;
        foreach($picked as $e){$error+=hypot(($e['vx']-$m['vx'])/$m['tolX'],($e['vy']-$m['vy'])/$m['tolY']);if($e['sameLine'])$same++;}
        $coverage=$support/max(1,min(count($codes),count($prices)));$quality=$support*4+$coverage*3+$same*.45+($s['learned']?.35:0)-$error-hypot($s['vx'],$s['vy'])*.001;
        if($best===null||$quality>$best['quality'])$best=$m+['picked'=>$picked,'coverage'=>$coverage,'quality'=>$quality];
    }return$best;
}
$edges=candidate_edges($codes,$prices);$model=best_model($edges,$codes,$prices,$models);$rows=[];$learned=null;
if(!$prices||!$model){foreach($codes as $c)$rows[]=['code'=>(string)($c['text']??''),'price'=>'','matchScore'=>null];}
else{$by=[];foreach($model['picked'] as $e)$by[$e['ci']]=['price'=>(string)($prices[$e['pi']]['text']??''),'score'=>$e['score']];foreach($codes as $n=>$c)$rows[]=['code'=>(string)($c['text']??''),'price'=>$by[$n]['price']??'','matchScore'=>$by[$n]['score']??null];
    if(count($model['picked'])>=2&&$model['coverage']>=.5){$vx=0;$vy=0;foreach($model['picked'] as $e){$vx+=$e['vx'];$vy+=$e['vy'];}$learned=['vx'=>$vx/count($model['picked']),'vy'=>$vy/count($model['picked'])];}}
respond(['rows'=>$rows,'learnedModel'=>$learned,'stored'=>false]);
