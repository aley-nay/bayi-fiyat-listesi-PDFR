<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';db()->query('SELECT 1');respond(['ok'=>true,'storage'=>'mysql','pdfStored'=>false]);
