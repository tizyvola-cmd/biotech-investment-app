# Aggiorna codice + UI sul VPS (91.99.15.48) senza sovrascrivere data/ sul server.
# Deploys ONLY from `git archive HEAD` (never the working tree).
# Uso: powershell -ExecutionPolicy Bypass -File scripts\deploy_vps_update.ps1
# Opzionale: -SkipBuild se dist/ e gia aggiornato; -AllowNonMain emergenza.

param(
    [string]$SshHost = "root@91.99.15.48",
    [string]$RemoteDir = "/opt/biotech",
    [switch]$SkipBuild,
    [switch]$AllowNonMain
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Assert-DeployCleanTree {
    $branch = (git -C $Root rev-parse --abbrev-ref HEAD 2>$null).Trim()
    $head = (git -C $Root rev-parse HEAD 2>$null).Trim()
    $main = (git -C $Root rev-parse main 2>$null).Trim()
    if (-not $AllowNonMain) {
        if ($branch -ne "main") {
            throw "[deploy] Refuse: on branch '$branch' - checkout main first, or pass -AllowNonMain"
        }
        if ($main -and $head -and $head -ne $main) {
            throw "[deploy] Refuse: HEAD ($head) != main ($main)"
        }
    }
    # Dirty tracked files
    $porcelain = git -C $Root status --porcelain
    if ($porcelain) {
        $dirtyTracked = @($porcelain | Where-Object { $_ -match '^(M|A|D|R|C|U|\sM|\sD|MM|MD|AM)' })
        $untrackedSrc = @(
            $porcelain |
                Where-Object { $_ -match '^\?\?' } |
                ForEach-Object { $_.Substring(3).Trim() } |
                Where-Object {
                    $_ -match '^(desktop-ui/src/|mobile-ui/src/|prediction/|scripts/|supernova_api\.py|data_orchestrator\.py)' -or
                    $_ -match '\.(py|ts|tsx|js|mjs|ps1)$'
                }
        )
        if ($dirtyTracked.Count -gt 0 -or $untrackedSrc.Count -gt 0) {
            Write-Host "[deploy] Dirty / untracked source:" -ForegroundColor Red
            $dirtyTracked | Select-Object -First 30 | ForEach-Object { Write-Host "  $_" }
            $untrackedSrc | Select-Object -First 30 | ForEach-Object { Write-Host "  ?? $_" }
            throw "[deploy] Refuse: working tree dirty or has untracked source - commit/stash first (deploy uses git archive HEAD only)"
        }
    }
    Write-Host "[deploy] branch=$branch commit=$head (clean; packing git archive HEAD)" -ForegroundColor Cyan
    Set-Content -Path (Join-Path $Root "DEPLOYED_COMMIT.txt") -Value $head -Encoding ascii
    return $head
}

$head = Assert-DeployCleanTree

if (-not $SkipBuild) {
    # Clean tree == HEAD, so building here is reproducible with the archived commit.
    & "$PSScriptRoot\build_desktop_web.ps1"
    $py = Join-Path $Root ".venv\Scripts\python.exe"
    if (-not (Test-Path $py)) { $py = "py" }
    & $py (Join-Path $PSScriptRoot "gen_mobile_pwa_icons.py")
    & "$PSScriptRoot\build_mobile_vps.ps1"
}

$Stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$TarLocal = Join-Path $env:TEMP "biotech_deploy_$Stamp.tar.gz"
$ArchiveDir = Join-Path $env:TEMP "biotech_archive_$Stamp"
New-Item -ItemType Directory -Force -Path $ArchiveDir | Out-Null

Write-Host "[deploy] git archive HEAD (never working-tree tar) ..." -ForegroundColor Cyan
$ArchiveTar = Join-Path $env:TEMP "biotech_git_archive_$Stamp.tar"
git -C $Root archive --format=tar -o $ArchiveTar HEAD
if (-not (Test-Path $ArchiveTar)) { throw "[deploy] git archive failed" }

# Re-pack excluding runtime secrets / data paths that may still be in tree history paths,
# and inject DEPLOYED_COMMIT.txt stamp.
tar -xf $ArchiveTar -C $ArchiveDir
Set-Content -Path (Join-Path $ArchiveDir "DEPLOYED_COMMIT.txt") -Value $head -Encoding ascii
# Drop env profiles that must stay server-local if present in archive
@(
    "config/profiles/desktop_web_host.env",
    "config/profiles/mobile_v3_host.env",
    ".env"
) | ForEach-Object {
    $p = Join-Path $ArchiveDir ($_ -replace "/", [IO.Path]::DirectorySeparatorChar)
    if (Test-Path $p) { Remove-Item -Force $p -ErrorAction SilentlyContinue }
}
tar -czf $TarLocal -C $ArchiveDir .
Remove-Item $ArchiveTar -Force -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $ArchiveDir -ErrorAction SilentlyContinue

$RemoteTar = "/tmp/biotech_deploy_$Stamp.tar.gz"
Write-Host "[deploy] Upload -> $SshHost ..." -ForegroundColor Cyan
scp $TarLocal "${SshHost}:${RemoteTar}"

Write-Host "[deploy] Estrazione + restart supernova-web ..." -ForegroundColor Cyan
$deployCmd = "cd '$RemoteDir' && tar -xzf '$RemoteTar' && rm -f '$RemoteTar' && systemctl restart supernova-web && sleep 2 && systemctl is-active supernova-web && curl -s -o /dev/null -w 'health:%{http_code}\n' http://127.0.0.1:8765/api/health && cat DEPLOYED_COMMIT.txt"
ssh $SshHost $deployCmd

Write-Host "[deploy] Sync desktop-ui/dist (bundle + index.html) ..." -ForegroundColor Cyan
scp -r (Join-Path $Root "desktop-ui\dist\*") "${SshHost}:/opt/biotech/desktop-ui/dist/"

Write-Host "[deploy] Sync mobile-ui/dist -> /mobile/ ..." -ForegroundColor Cyan
ssh $SshHost "mkdir -p /opt/biotech/mobile-ui/dist"
scp -r (Join-Path $Root "mobile-ui\dist\*") "${SshHost}:/opt/biotech/mobile-ui/dist/"

Remove-Item $TarLocal -Force -ErrorAction SilentlyContinue
if (-not $SkipBuild) {
    Write-Host "[deploy] Ripristino desktop-ui/dist per Electron locale (build:electron) ..." -ForegroundColor Cyan
    Push-Location (Join-Path $Root "desktop-ui")
    try {
        npm run build:electron
    } finally {
        Pop-Location
    }
}
Write-Host "[deploy] OK commit=$head" -ForegroundColor Green
Write-Host "  Desktop: http://91.99.15.48:8765/" -ForegroundColor Green
Write-Host "  Mobile:  http://91.99.15.48:8765/mobile/" -ForegroundColor Green
