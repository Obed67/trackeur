$ErrorActionPreference = 'Stop'

$base = 'http://localhost:3000'
if ($env:PORT) {
  $base = "http://localhost:$($env:PORT)"
}

Write-Host "Brute force : 20 echecs sur $base/login"
1..20 | ForEach-Object {
  Invoke-WebRequest -Uri "$base/login" -Method POST -ContentType 'application/json' -Body '{"email":"ada@example.com","password":"wrong"}' -SkipHttpErrorCheck | Out-Null
}

Write-Host "Scan de chemins sensibles"
$paths = @(
  '/.env',
  '/.git',
  '/wp-admin',
  '/wp-login.php',
  '/admin',
  '/phpmyadmin',
  '/config.php',
  '/server-status'
)
foreach ($path in $paths) {
  Invoke-WebRequest -Uri "$base$path" -SkipHttpErrorCheck | Out-Null
}

Write-Host "Termine. La console doit afficher bruteForce et routeScan."
