<?php
header('Content-Type: application/json; charset=utf-8');

$configPath = __DIR__ . '/config.php';
if (!is_file($configPath)) {
  http_response_code(500);
  echo json_encode(['error' => 'Missing config.php — copy config.sample.php and fill DB credentials.']);
  exit;
}

$config = require $configPath;

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = $config['cors_origins'] ?? [];
if ($origin && in_array($origin, $allowed, true)) {
  header('Access-Control-Allow-Origin: ' . $origin);
  header('Vary: Origin');
} elseif (!$origin) {
  // Same-origin / non-browser clients (no Origin header)
  header('Access-Control-Allow-Origin: *');
}
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Admin-Token');
header('Access-Control-Max-Age: 86400');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

require_once __DIR__ . '/db.php';

function json_body(): array {
  $raw = file_get_contents('php://input');
  if ($raw === false || $raw === '') {
    return [];
  }
  $data = json_decode($raw, true);
  return is_array($data) ? $data : [];
}

function respond(array $payload, int $code = 200): void {
  http_response_code($code);
  echo json_encode($payload);
  exit;
}

function require_method(string $method): void {
  if (strtoupper($_SERVER['REQUEST_METHOD'] ?? '') !== strtoupper($method)) {
    respond(['error' => 'Method not allowed'], 405);
  }
}

function client_ip(): string {
  return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

/** Simple file-based throttle: max $max requests per $windowSeconds per IP+route. */
function rate_limit(string $bucket, int $max = 60, int $windowSeconds = 60): void {
  $dir = sys_get_temp_dir() . '/myvicroads-rate';
  if (!is_dir($dir)) {
    @mkdir($dir, 0700, true);
  }
  $key = preg_replace('/[^a-zA-Z0-9._-]/', '_', $bucket . '_' . client_ip());
  $file = $dir . '/' . $key . '.json';
  $now = time();
  $data = ['start' => $now, 'count' => 0];
  if (is_file($file)) {
    $parsed = json_decode((string) file_get_contents($file), true);
    if (is_array($parsed) && isset($parsed['start'], $parsed['count'])) {
      $data = $parsed;
    }
  }
  if ($now - (int) $data['start'] >= $windowSeconds) {
    $data = ['start' => $now, 'count' => 0];
  }
  $data['count'] = (int) $data['count'] + 1;
  @file_put_contents($file, json_encode($data), LOCK_EX);
  if ($data['count'] > $max) {
    respond(['error' => 'Too many requests'], 429);
  }
}

function require_admin_token(PDO $pdo): array {
  $token = $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? '';
  if ($token === '' || strlen($token) < 32) {
    respond(['error' => 'Unauthorized'], 401);
  }
  $stmt = $pdo->prepare(
    'SELECT device_id, display_name, status, is_admin, admin_token
     FROM devices WHERE admin_token = ? AND is_admin = 1 LIMIT 1'
  );
  $stmt->execute([$token]);
  $admin = $stmt->fetch();
  if (!$admin || $admin['status'] !== 'approved') {
    respond(['error' => 'Unauthorized'], 401);
  }
  return $admin;
}

function new_admin_token(): string {
  return bin2hex(random_bytes(32));
}

function notify_admin_new_device(array $config, array $device): void {
  $email = trim((string) ($config['admin_email'] ?? ''));
  if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    return;
  }
  $subject = 'myVicRoads: new device pending approval';
  $body = "A new device is waiting for approval.\n\n"
    . 'Device ID: ' . ($device['device_id'] ?? '') . "\n"
    . 'Name: ' . ($device['display_name'] ?? '') . "\n"
    . 'Platform: ' . ($device['platform'] ?? '') . "\n"
    . 'Model: ' . ($device['model'] ?? '') . "\n"
    . "\nOpen Device approvals in the admin app to Approve or Disapprove.\n";
  $headers = 'From: noreply@' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . "\r\n"
    . "Content-Type: text/plain; charset=utf-8\r\n";
  @mail($email, $subject, $body, $headers);
}
