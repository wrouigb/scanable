<?php
/**
 * Copy this file to config.php on the InfinityFree host and fill in values.
 * Never commit config.php (it is gitignored).
 */
return [
  // MySQL from InfinityFree control panel / phpMyAdmin
  'db_host' => 'sqlXXX.infinityfree.com',
  'db_name' => 'if0_XXXXXXX_devices',
  'db_user' => 'if0_XXXXXXX',
  'db_pass' => 'YOUR_DB_PASSWORD',

  // Optional: notify on new pending device (best-effort on free hosts)
  'admin_email' => '',

  // Origins allowed to call this API (Capacitor WebView + your site)
  'cors_origins' => [
    'capacitor://localhost',
    'https://localhost',
    'http://localhost',
    'ionic://localhost',
    // 'https://yourname.infinityfreeapp.com',
  ],
];
