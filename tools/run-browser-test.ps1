param(
    [Parameter(Mandatory = $true)]
    [string]$Script
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$bundledNode = Join-Path $env:USERPROFILE ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
$node = if (Test-Path -LiteralPath $bundledNode) {
    $bundledNode
} else {
    (Get-Command node -ErrorAction Stop).Source
}
$target = Join-Path $PSScriptRoot $Script
if (!(Test-Path -LiteralPath $target)) { throw "浏览器测试不存在：$Script" }
if (!$env:SKILL_BATTLE_BROWSER) {
    $chrome = Join-Path $env:LOCALAPPDATA "Google/Chrome/Application/chrome.exe"
    if (Test-Path -LiteralPath $chrome) { $env:SKILL_BATTLE_BROWSER = $chrome }
}
$defaultPort = if ($Script -eq "test-combat-release-browser.cjs") { 18123 } else { 18095 }
$port = if ($env:PORT) { [int]$env:PORT } else { $defaultPort }
$url = if ($env:SKILL_BATTLE_URL) { $env:SKILL_BATTLE_URL } else { "http://127.0.0.1:$port" }
$server = $null
try {
    try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null }
    catch {
        $oldPort = $env:PORT
        $env:PORT = "$port"
        $server = Start-Process -FilePath $node -ArgumentList (Join-Path $PSScriptRoot "preview-skill-battle.cjs") -WorkingDirectory $root -WindowStyle Hidden -PassThru
        $env:PORT = $oldPort
        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 250
            try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null; $ready = $true; break } catch { }
        }
        if (!$ready) { throw "预览服务未启动：$url" }
    }
    & $node $target
    if ($LASTEXITCODE -ne 0) { throw "浏览器测试失败：$Script" }
} finally {
    if ($server -and !$server.HasExited) { Stop-Process -Id $server.Id -Force }
}
