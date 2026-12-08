<?php
require_once __DIR__ . '/bootstrap.php';

require_method('POST');
rate_limit('decide', 60, 60);

$body = json_body();
$targetId = trim((string) ($body['deviceId'] ?? ''));
$decision = strtolower(trim((string) ($body['decision'] ?? '')));

if ($targetId === '' || strlen($targetId) > 64 || !preg_match('/^[a-zA-Z0-9_-]+$/', $targetId)) {
  respond(['error' => 'Invalid deviceId'], 400);
}
if ($decision !== 'approve' && $decision !== 'deny') {
  respond(['error' => 'decision must be approve or deny'], 400);
}

$pdo = db();
$admin = require_admin_token($pdo);

if ($targetId === $admin['device_id']) {
  respond(['error' => 'Cannot change status of the admin device'], 400);
}

$status = $decision === 'approve' ? 'approved' : 'denied';

$stmt = $pdo->prepare(
  "UPDATE devices
   SET status = ?, decided_at = NOW(), updated_at = NOW()
   WHERE device_id = ? AND status = 'pending'"
);
$stmt->execute([$status, $targetId]);

if ($stmt->rowCount() === 0) {
  $check = $pdo->prepare('SELECT status FROM devices WHERE device_id = ? LIMIT 1');
  $check->execute([$targetId]);
  $row = $check->fetch();
  if (!$row) {
    respond(['error' => 'Device not found'], 404);
  }
  respond([
    'deviceId' => $targetId,
    'status' => $row['status'],
    'message' => 'No change (device was not pending)',
  ]);
}

respond([
  'deviceId' => $targetId,
  'status' => $status,
]);
