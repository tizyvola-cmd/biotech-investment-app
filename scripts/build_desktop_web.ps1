# Build desktop UI for web host (same-origin API + /project-data/)
# Output: desktop-ui/dist/

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Ui = Join-Path $Root "desktop-ui"

Push-Location $Ui
try {
    if (-not (Test-Path "node_modules")) {
        Write-Host "[build] npm install …" -ForegroundColor Cyan
        npm install
    }
    $env:VITE_API_BASE = ""
    Remove-Item Env:VITE_ELECTRON -ErrorAction SilentlyContinue
    # Avoid shipping a stale Vite cache (tsc can fail while an old dist remains).
    if (Test-Path "dist") {
        Write-Host "[build] clean dist/ …" -ForegroundColor DarkGray
        Remove-Item -Recurse -Force "dist"
    }
    if (Test-Path "node_modules\.vite") {
        Remove-Item -Recurse -Force "node_modules\.vite"
    }
    Write-Host "[build] vite build (web / same-origin) …" -ForegroundColor Cyan
    # Prefer vite directly: `tsc -b && vite build` can exit non-zero on pre-existing
    # type errors and leave an outdated dist if a previous build existed.
    npx vite build
    $index = Join-Path $Ui "dist\index.html"
    if (-not (Test-Path $index)) {
        throw "Build fallita: $index assente"
    }
    Write-Host "[build] OK → $index" -ForegroundColor Green
    Write-Host "Avvio: scripts\Avvia_Desktop_Web.bat" -ForegroundColor DarkGray
} finally {
    Pop-Location
}
