param([ValidateSet('Admin','Profissional')][string]$Perfil = 'Admin')

$ErrorActionPreference = 'Stop'
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$backend = Split-Path -Parent $PSScriptRoot
$kind = if ($Perfil -eq 'Profissional') { 'professional' } else { 'admin' }
$secure = Read-Host 'Nova senha da conta de demonstração' -AsSecureString
$confirm = Read-Host 'Confirme a nova senha' -AsSecureString
$password = [System.Net.NetworkCredential]::new('', $secure).Password
if ($password -cne [System.Net.NetworkCredential]::new('', $confirm).Password) {
    throw 'As senhas digitadas são diferentes.'
}
Push-Location -LiteralPath $backend
try {
    $password | node --env-file=.env demo/definir-senha.mjs $kind
    if ($LASTEXITCODE -ne 0) { throw 'O Supabase Auth não confirmou a alteração.' }
    $secure | ConvertFrom-SecureString | Set-Content -LiteralPath ".env.pi-demo-$kind.dpapi"
} finally {
    Remove-Variable password -ErrorAction SilentlyContinue
    Pop-Location
}
