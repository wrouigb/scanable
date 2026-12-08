<?php
require_once __DIR__ . '/bootstrap.php';

require_method('POST');
rate_limit('register', 30, 60);

$body = json_body();
$deviceId = trim((string) ($body['deviceId'] ?? ''));
$displayName = trim((string) ($body['displayName'] ?? ''));
$platform = trim((string) ($body['platform'] ?? 'unknown'));
$model = trim((string) ($body['model'] ?? ''));

if ($deviceId === '' || strlen($deviceId) > 64 || !preg_match('/^[a-zA-Z0-9_-]+$/', $deviceId)) {
  respond(['error' => 'Invalid deviceId'], 400);
}
if (strlen($displayName) > 255) {
  $displayName = substr($displayName, 0, 255);
}
if (strlen($platform) > 64) {
  $platform = substr($platform, 0, 64);
}
if (strlen($model) > 255) {
  $model = substr($model, 0, 255);
}
if ($displayName === '') {
  $displayName = $model !== '' ? $model : 'Unknown device';
}

$pdo = db();
$config = require __DIR__ . '/config.php';
$gotLock = false;

try {
  // Serialize first-device bootstrap across concurrent installs
  $lockStmt = $pdo->query("SELECT GET_LOCK('myvicroads_device_register', 10)");
  $gotLock = ((int) ($lockStmt->fetchColumn() ?? 0)) === 1;
  if (!$gotLock) {
    respond(['error' => 'Registration busy, try again'], 503);
  }

  $pdo->beginTransaction();

  $existingStmt = $pdo->prepare('SELECT * FROM devices WHERE device_id = ? FOR UPDATE');
  $existingStmt->execute([$deviceId]);
  $existing = $existingStmt->fetch();

  if ($existing) {
    $upd = $pdo->prepare(
      'UPDATE devices SET display_name = ?, platform = ?, model = ? WHERE device_id = ?'
    );
    $upd->execute([$displayName, $platform, $model, $deviceId]);
    $pdo->commit();

    $out = [
      'status' => $existing['status'],
      'isAdmin' => (bool) (int) $existing['is_admin'],
    ];
    // Re-issue token to the admin device only (never to other devices).
    if ((int) $existing['is_admin'] === 1 && !empty($existing['admin_token'])) {
      $out['adminToken'] = $existing['admin_token'];
    }
    respond($out);
  }

  $countStmt = $pdo->query('SELECT COUNT(*) AS c FROM devices');
  $count = (int) ($countStmt->fetch()['c'] ?? 0);
  $isFirst = $count === 0;

  $status = $isFirst ? 'approved' : 'pending';
  $isAdmin = $isFirst ? 1 : 0;
  $adminToken = $isFirst ? new_admin_token() : null;
  $decidedAt = $isFirst ? date('Y-m-d H:i:s') : null;

  $ins = $pdo->prepare(
    'INSERT INTO devices
      (device_id, display_name, platform, model, status, is_admin, admin_token, decided_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  $ins->execute([
    $deviceId,
    $displayName,
    $platform,
    $model,
    $status,
    $isAdmin,
    $adminToken,
    $decidedAt,
  ]);

  $pdo->commit();

  if (!$isFirst && $status === 'pending') {
    notify_admin_new_device($config, [
      'device_id' => $deviceId,
      'display_name' => $displayName,
      'platform' => $platform,
      'model' => $model,
    ]);
  }

  $out = [
    'status' => $status,
    'isAdmin' => (bool) $isAdmin,
  ];
  if ($adminToken) {
    $out['adminToken'] = $adminToken;
  }
  respond($out);
} catch (Throwable $e) {
  if ($pdo->inTransaction()) {
    $pdo->rollBack();
  }
  respond(['error' => 'Registration failed'], 500);
} finally {
  if ($gotLock) {
    try {
      $pdo->query("SELECT RELEASE_LOCK('myvicroads_device_register')");
    } catch (Throwable $ignored) {
      // ignore
    }
  }
}
