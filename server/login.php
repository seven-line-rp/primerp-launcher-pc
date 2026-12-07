<?php
declare(strict_types=1);
// PHP 8.1+ and pdo_mysql. Deploy alongside the game database, behind HTTPS.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function respond(int $status, array $body = []): never {
    http_response_code($status);
    echo json_encode((object)$body, JSON_UNESCAPED_UNICODE);
    exit;
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') respond(405);
$key = getenv('LAUNCHER_BRIDGE_KEY');
if (!$key || !hash_equals($key, $_SERVER['HTTP_X_LAUNCHER_KEY'] ?? '')) respond(503);
$input = json_decode(file_get_contents('php://input', false, null, 0, 4096), true);
$nick = $input['nick'] ?? null;
$password = $input['password'] ?? null;
if (!is_string($nick) || $nick === '' || strlen($nick)>96 || !is_string($password) || $password === '' || strlen($password)>512) respond(400);
try {
    $db = new PDO('mysql:host=127.0.0.1;dbname='.getenv('DB_DATABASE').';charset=utf8mb4', getenv('DB_USER'), getenv('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES=>false
    ]);
    try {
        $query=$db->prepare('SELECT u_name,u_password,u_googleauth_status,u_graph_code_status,u_vk_id_status FROM users WHERE u_name=? LIMIT 1');
        $query->execute([$nick]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? null) !== 1054) throw $e;
        $query=$db->prepare('SELECT * FROM users WHERE u_name=? LIMIT 1');
        $query->execute([$nick]);
    }
    $user=$query->fetch(PDO::FETCH_ASSOC);
    if (!$user || !hash_equals(strtolower($user['u_password']),md5($password))) respond(401);
    foreach (['u_googleauth_status','u_graph_code_status','u_vk_id_status'] as $flag) {
        if (!empty($user[$flag])) respond(403);
    }
    respond(200,['nickname'=>$user['u_name']]);
} catch (Throwable $e) { respond(503); }
