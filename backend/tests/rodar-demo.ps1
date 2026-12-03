param([string]$Evidencias, [string]$NomeEsperado, [switch]$SomenteRepasses, [switch]$SomenteAgendaComum)

$ErrorActionPreference = 'Stop'
$backend = Split-Path -Parent $PSScriptRoot
if ($Evidencias) {
    $env:PI_DEMO_TEST_EVIDENCE = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Evidencias)
}
if ($NomeEsperado) {
    $env:PI_DEMO_TEST_PROFILE = $NomeEsperado
}
if ($SomenteRepasses) {
    $env:PI_DEMO_TEST_PAYOUT_ONLY = '1'
}
if ($SomenteAgendaComum) {
    $env:PI_DEMO_TEST_READONLY = '1'
}
Push-Location -LiteralPath $backend
try {
    $admin = Get-Content -LiteralPath '.env.pi-demo-admin.dpapi' | ConvertTo-SecureString
    $observer = Get-Content -LiteralPath '.env.pi-demo-observer.dpapi' | ConvertTo-SecureString
    $env:PI_DEMO_TEST_ADMIN = [System.Net.NetworkCredential]::new('', $admin).Password
    $env:PI_DEMO_TEST_OBSERVER = [System.Net.NetworkCredential]::new('', $observer).Password
    if ($SomenteAgendaComum) {
        $professional = Get-Content -LiteralPath '.env.pi-demo-professional.dpapi' | ConvertTo-SecureString
        $env:PI_DEMO_TEST_PROFESSIONAL = [System.Net.NetworkCredential]::new('', $professional).Password
    }
    npm.cmd run test:demo
    if ($LASTEXITCODE -ne 0) { throw 'A verificação da demonstração encontrou falhas.' }
} finally {
    Remove-Item Env:PI_DEMO_TEST_ADMIN, Env:PI_DEMO_TEST_OBSERVER, Env:PI_DEMO_TEST_EVIDENCE, Env:PI_DEMO_TEST_PROFILE, Env:PI_DEMO_TEST_PAYOUT_ONLY, Env:PI_DEMO_TEST_READONLY, Env:PI_DEMO_TEST_PROFESSIONAL -ErrorAction SilentlyContinue
    Pop-Location
}
