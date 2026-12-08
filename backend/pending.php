<?php
require_once __DIR__ . '/bootstrap.php';

require_method('GET');
rate_limit('pending', 60, 60);

$pdo = db();
require_admin_token($pdo);

$stmt = $pdo->query(
  "SELECT device_id, display_name, platform, model, created_at
   FROM devices
   WHERE status = 'pending'
   ORDER BY created_at ASC"
);
$rows = $stmt->fetchAll();

$devices = array_map(static function (array $row): array {
  return [
    'deviceId' => $row['device_id'],
    'displayName' => $row['display_name'],
    'platform' => $row['platform'],
    'model' => $row['model'],
    'createdAt' => $row['created_at'],
  ];
}, $rows);

respond(['devices' => $devices]);
