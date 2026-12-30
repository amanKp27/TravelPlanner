$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$dbServices = @('services/auth-service', 'services/search-service', 'services/booking-service', 'services/payment-service')
$packages = $dbServices + @('services/gateway', 'services/notification-service', 'services/ai-assistant-service', 'services/mcp-server', 'frontend', 'tests')
foreach ($package in $packages) {
    Push-Location (Join-Path $root $package)
    try {
        npm.cmd ci --no-fund --no-audit
        if ($LASTEXITCODE -ne 0) { throw "Dependency install failed in $package" }
        if ($dbServices -contains $package) {
            npm.cmd run db:generate
            if ($LASTEXITCODE -ne 0) { throw "Prisma client generation failed in $package" }
            & '.\node_modules\.bin\prisma.cmd' migrate deploy
            if ($LASTEXITCODE -ne 0) { throw "Database migration failed in $package" }
        }
    } finally {
        Pop-Location
    }
}
