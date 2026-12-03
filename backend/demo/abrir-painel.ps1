param([ValidateSet('Admin','Profissional')][string]$Perfil = 'Admin')

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$backend = Split-Path -Parent $PSScriptRoot
$kind = if ($Perfil -eq 'Profissional') { 'professional' } else { 'admin' }
Push-Location -LiteralPath $backend
try {
    $secure = Get-Content -LiteralPath ".env.pi-demo-$kind.dpapi" | ConvertTo-SecureString
    [System.Net.NetworkCredential]::new('', $secure).Password |
        node --env-file=.env demo/abrir-painel.mjs $kind
    if ($LASTEXITCODE -ne 0) { throw 'O painel da demonstração não abriu.' }
} finally {
    Pop-Location
}
