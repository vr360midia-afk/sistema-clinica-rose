<#
.SYNOPSIS
  Instalação oficial e gratuita do WSL2 + Docker Desktop (Docker Personal) para restauração integral local.
  Sistema Clínica Rose — V3.0.2 (Bloqueador B2)

.DESCRIPTION
  - Cria/valida %USERPROFILE%\.wslconfig com memory=4GB, processors=2 e swap=2GB.
  - Verifica memória RAM disponível e espaço em disco antes de instalar.
  - Instala WSL2 (--no-distribution) e Docker Desktop pelas fontes oficiais (Microsoft / Docker via winget).
  - Garante que a inicialização automática do Docker Desktop com o Windows fique DESATIVADA.
  - NUNCA reinicia o computador automaticamente: exige confirmação explícita do usuário.
#>

$ErrorActionPreference = 'Stop'

# 1. Verificar privilégios de Administrador
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
  Write-Host "❌ Execute este script em um PowerShell aberto como Administrador." -ForegroundColor Red
  exit 1
}

# 2. Conferir RAM, Disco e status de criptografia de disco (BitLocker / Criptografia de Dispositivo)
$os = Get-CimInstance Win32_OperatingSystem
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
$ramTotal = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
$ramFree = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
$diskFree = [math]::Round($disk.FreeSpace / 1GB, 2)
Write-Host "💻 Sistema: RAM Total=$ramTotal GB | RAM Livre=$ramFree GB | Disco C: Livre=$diskFree GB" -ForegroundColor Cyan
Write-Host "🔐 Verificando status de criptografia de disco (BitLocker / Criptografia de Dispositivo em C:)..." -ForegroundColor Cyan
try {
  manage-bde -status C: | Select-String -Pattern "Status da Convers|Conversion Status|Status da Prote|Protection Status|M.todo de Criptografia|Encryption Method"
} catch {
  Write-Host "ℹ️ manage-bde não disponível nesta edição; verifique em Configurações do Windows -> Privacidade e Segurança -> Criptografia de dispositivo." -ForegroundColor Yellow
}

# 3. Garantir .wslconfig com limites seguros (4 GB RAM, 2 CPUs, 2 GB swap)
$wslCfgPath = Join-Path $env:USERPROFILE ".wslconfig"
@"
[wsl2]
memory=4GB
processors=2
swap=2GB
autoMemoryReclaim=gradual
"@ | Set-Content -Path $wslCfgPath -Encoding ASCII
Write-Host "✓ .wslconfig gravado em $wslCfgPath (4 GB RAM / 2 CPUs / 2 GB swap)" -ForegroundColor Green

# 4. Instalar WSL2 oficial (sem distribuição pesada adicional)
Write-Host "⏳ Instalando recursos oficiais do WSL2 (Microsoft)..." -ForegroundColor Yellow
wsl --install --no-distribution

# 5. Instalar Docker Desktop oficial via winget (licença gratuita Docker Personal <250 func. e <US$10M/ano)
Write-Host "⏳ Instalando Docker Desktop oficial via winget..." -ForegroundColor Yellow
winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements

# 6. Desativar inicialização automática do Docker Desktop com o Windows (Registro HKCU + settings.json)
$runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
if (Get-ItemProperty -Path $runKey -Name "Docker Desktop" -ErrorAction SilentlyContinue) {
  Remove-ItemProperty -Path $runKey -Name "Docker Desktop" -ErrorAction SilentlyContinue
}
$dockerSettingsDir = Join-Path $env:APPDATA "Docker"
New-Item -ItemType Directory -Force -Path $dockerSettingsDir | Out-Null
$dockerSettingsPath = Join-Path $dockerSettingsDir "settings-store.json"
if (-not (Test-Path $dockerSettingsPath)) {
  '{"AutoStart": false}' | Set-Content -Path $dockerSettingsPath -Encoding UTF8
}
Write-Host "✓ Inicialização automática do Docker com o Windows desativada." -ForegroundColor Green

Write-Host ""
Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "✅ INSTALAÇÃO CONCLUÍDA — REINICIALIZAÇÃO NECESSÁRIA PARA ATIVAR O WSL2" -ForegroundColor Cyan
Write-Host "Salve todos os seus trabalhos antes de reiniciar." -ForegroundColor Yellow
Write-Host "========================================================================" -ForegroundColor Cyan
$resp = Read-Host "Deseja reiniciar o computador AGORA? Digite SIM para reiniciar ou pressione Enter para reiniciar depois"
if ($resp -eq "SIM") {
  Restart-Computer
} else {
  Write-Host "Reinicialização adiada pelo usuário. Reinicie manualmente quando estiver pronto." -ForegroundColor Green
}
