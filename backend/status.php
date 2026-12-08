<?php
require_once __DIR__ . '/bootstrap.php';

require_method('GET');
rate_limit('status', 120, 60);

$deviceId = trim((string) ($_GET['deviceId'] ?? ''));
if ($deviceId === '' || strlen($deviceId) > 64 || !preg_match('/^[a-zA-Z0-9_-]+$/', $deviceId)) {
  respond(['error' => 'Invalid deviceId'], 400);
}

$pdo = db();
$stmt = $pdo->prepare(
  'SELECT status, is_admin FROM devices WHERE device_id = ? LIMIT 1'
);
$stmt->execute([$deviceId]);
$row = $stmt->fetch();

if (!$row) {
  respond(['status' => 'unknown', 'isAdmin' => false]);
}

respond([
  'status' => $row['status'],
  'isAdmin' => (bool) (int) $row['is_admin'],
]);
