<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const MAX_JSON_BYTES = 1048576;

function respond(array $payload, int $status = 200): never {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function request_json(): array {
    if ((int)($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_JSON_BYTES) respond(['error' => 'İstek çok büyük.'], 413);
    $data = json_decode(file_get_contents('php://input') ?: '{}', true);
    if (!is_array($data)) respond(['error' => 'Geçersiz JSON.'], 400);
    return $data;
}

function config(): array {
    static $config;
    if ($config !== null) return $config;
    $external = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'stokfiyat-config.php';
    $file = is_file($external) ? require $external : [];
    return $config = [
        'db_host' => $file['db_host'] ?? getenv('STOKFIYAT_DB_HOST') ?: '127.0.0.1',
        'db_name' => $file['db_name'] ?? getenv('STOKFIYAT_DB_NAME') ?: 'stokfiyat',
        'db_user' => $file['db_user'] ?? getenv('STOKFIYAT_DB_USER') ?: '',
        'db_pass' => $file['db_pass'] ?? getenv('STOKFIYAT_DB_PASS') ?: '',
        'admin_token' => $file['admin_token'] ?? getenv('STOKFIYAT_ADMIN_TOKEN') ?: '',
    ];
}

function db(): PDO {
    static $pdo;
    if ($pdo instanceof PDO) return $pdo;
    $c = config();
    try {
        return $pdo = new PDO(
            "mysql:host={$c['db_host']};dbname={$c['db_name']};charset=utf8mb4",
            $c['db_user'], $c['db_pass'],
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
        );
    } catch (Throwable $error) {
        error_log('StokFiyat DB: ' . $error->getMessage());
        respond(['error' => 'Veritabanına bağlanılamadı.'], 503);
    }
}

function client_id(): string {
    $id = $_COOKIE['sf_client'] ?? '';
    if (preg_match('/^[a-f0-9]{32}$/', $id)) return $id;
    $id = bin2hex(random_bytes(16));
    setcookie('sf_client', $id, ['expires'=>time()+31536000,'path'=>'/','secure'=>!empty($_SERVER['HTTPS']),'httponly'=>true,'samesite'=>'Lax']);
    return $id;
}

function slugify(string $value): string {
    $map=['ç'=>'c','ğ'=>'g','ı'=>'i','ö'=>'o','ş'=>'s','ü'=>'u','Ç'=>'c','Ğ'=>'g','İ'=>'i','I'=>'i','Ö'=>'o','Ş'=>'s','Ü'=>'u'];
    $value=strtolower(strtr(trim($value),$map));
    return trim(preg_replace('/[^a-z0-9]+/','-',$value)??'','-');
}

function require_admin(): void {
    $header=$_SERVER['HTTP_AUTHORIZATION']??'';
    $token=preg_match('/^Bearer\s+(.+)$/i',$header,$m)?trim($m[1]):'';
    $expected=(string)config()['admin_token'];
    if($expected===''||!hash_equals($expected,$token))respond(['error'=>'Yetkisiz işlem.'],401);
}
