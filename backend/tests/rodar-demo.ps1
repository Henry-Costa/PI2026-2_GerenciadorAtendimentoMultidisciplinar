param([string]$Evidencias, [string]$NomeEsperado)

$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
if ($Evidencias) {
    $env:PI_DEMO_TEST_EVIDENCE = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Evidencias)
}
if ($NomeEsperado) {
    $env:PI_DEMO_TEST_PROFILE = $NomeEsperado
}
Push-Location -LiteralPath $backend
try {
    $admin = Get-Content -LiteralPath '.env.pi-demo-admin.dpapi' | ConvertTo-SecureString
    $observer = Get-Content -LiteralPath '.env.pi-demo-observer.dpapi' | ConvertTo-SecureString
    $env:PI_DEMO_TEST_ADMIN = [System.Net.NetworkCredential]::new('', $admin).Password
    $env:PI_DEMO_TEST_OBSERVER = [System.Net.NetworkCredential]::new('', $observer).Password
    npm.cmd run test:demo
    if ($LASTEXITCODE -ne 0) { throw 'A verificação da demonstração encontrou falhas.' }
} finally {
    Remove-Item Env:PI_DEMO_TEST_ADMIN, Env:PI_DEMO_TEST_OBSERVER, Env:PI_DEMO_TEST_EVIDENCE, Env:PI_DEMO_TEST_PROFILE -ErrorAction SilentlyContinue
    Pop-Location
}
