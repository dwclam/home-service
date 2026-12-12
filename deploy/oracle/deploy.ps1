# ==============================================================================
# deploy.ps1 - Build local (Frontend + Backend) & Deploy Nestify len Oracle VM
# Chay tu root repo: .\deploy\oracle\deploy.ps1
# ==============================================================================
param(
    [string]$Server = "ubuntu@140.245.97.137",
    [string]$SshKey = "C:\Users\DELL\Downloads\ssh-key-2026-09-14.key",
    [string]$RemoteDir = "/home/ubuntu/nestify",
    [string]$Domain = "ngdinhthuy.duckdns.org",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

function Write-Step($msg) { Write-Host "`n>> $msg" -ForegroundColor Cyan }
function Write-OK($msg)   { Write-Host "   [OK] $msg" -ForegroundColor Green }
function Write-Err($msg)  { Write-Host "   [FAIL] $msg" -ForegroundColor Red }

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$FrontendDir = Join-Path $RepoRoot "frontend"
$BackendDir  = Join-Path $RepoRoot "backend"
$OracleDir   = $PSScriptRoot

Write-Host "========================================" -ForegroundColor Magenta
Write-Host "  Deploy Nestify -> https://$Domain" -ForegroundColor Magenta
Write-Host "========================================" -ForegroundColor Magenta

if (-not $SkipBuild) {
    # 1. Build Frontend (tu dong npm ci neu package-lock.json co thu vien moi)
    Write-Step "Building Frontend (npm run build)..."
    Push-Location $FrontendDir
    try {
        $lockFile = Join-Path $FrontendDir "package-lock.json"
        $installedLock = Join-Path $FrontendDir "node_modules\.package-lock.json"
        if (-not (Test-Path $installedLock) -or ((Get-Item $lockFile).LastWriteTimeUtc -gt (Get-Item $installedLock).LastWriteTimeUtc)) {
            Write-Step "Detected new frontend dependencies -> running npm ci..."
            npm ci
            if ($LASTEXITCODE -ne 0) { Write-Err "Frontend npm ci failed"; exit 1 }
        }
        $env:VITE_API_URL = "/api"
        npm run build
        if ($LASTEXITCODE -ne 0) { Write-Err "Frontend build failed"; exit 1 }
    } finally {
        Pop-Location
    }
    Write-OK "Frontend build thanh cong"

    # 2. Tu dong chon JDK 21+ neu JAVA_HOME mac dinh < 21
    $currentJavaVer = 0
    if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\javac.exe"))) {
        $verOut = & (Join-Path $env:JAVA_HOME "bin\javac.exe") -version 2>&1 | Out-String
        if ($verOut -match 'javac\s+(\d+)') { $currentJavaVer = [int]$matches[1] }
    }
    if ($currentJavaVer -lt 21) {
        $searchRoots = @(
            (Join-Path $env:USERPROFILE ".jdks"),
            "C:\Program Files\Java",
            "C:\Program Files\Eclipse Adoptium",
            "C:\Program Files\Microsoft"
        ) | Where-Object { Test-Path $_ }

        $jdkCandidates = Get-ChildItem -Path $searchRoots -Directory -ErrorAction SilentlyContinue |
            Where-Object { Test-Path (Join-Path $_.FullName "bin\javac.exe") } |
            ForEach-Object {
                $v = 0
                $vo = & (Join-Path $_.FullName "bin\javac.exe") -version 2>&1 | Out-String
                if ($vo -match 'javac\s+(\d+)') { $v = [int]$matches[1] }
                [PSCustomObject]@{ Path = $_.FullName; Version = $v }
            } |
            Where-Object { $_.Version -ge 21 }

        $chosenJdk = ($jdkCandidates | Where-Object { $_.Version -eq 21 } | Select-Object -First 1)
        if (-not $chosenJdk) {
            $chosenJdk = ($jdkCandidates | Sort-Object Version | Select-Object -First 1)
        }
        if ($chosenJdk) {
            $env:JAVA_HOME = $chosenJdk.Path
            $env:PATH = (Join-Path $chosenJdk.Path "bin") + ";" + $env:PATH
            Write-OK "Tu dong chon JDK $($chosenJdk.Version): $($chosenJdk.Path)"
        } else {
            Write-Err "Can JDK 21+ de build Backend (hien tai JAVA_HOME la JDK $currentJavaVer)."
            exit 1
        }
    }

    # 3. Build Backend JAR
    Write-Step "Building Backend JAR (mvnw package -DskipTests)..."
    Push-Location $BackendDir
    try {
        & .\mvnw.cmd package -DskipTests -B
        if ($LASTEXITCODE -ne 0) { Write-Err "Backend build failed"; exit 1 }
    } finally {
        Pop-Location
    }
    Write-OK "Backend build thanh cong"
}

$JarFile = Get-ChildItem -Path (Join-Path $BackendDir "target") -Filter "*.jar" |
    Where-Object { $_.Name -notlike "*.original" } |
    Select-Object -First 1

if (-not $JarFile) {
    Write-Err "Khong tim thay file JAR trong backend/target"
    exit 1
}

# 3. Chuan bi thu muc tren server & tao .env lan dau neu chua co
Write-Step "Preparing remote directory ($RemoteDir)..."
$initCmd = @"
mkdir -p $RemoteDir/dist
if [ ! -f $RemoteDir/.env ]; then
  cat << EOF > $RemoteDir/.env
DOMAIN=$Domain
POSTGRES_DB=nestify
POSTGRES_USER=nestify
POSTGRES_PASSWORD=`$(openssl rand -hex 24)
DDL_AUTO=update
FLYWAY_ENABLED=false
BANK_ACCOUNT_ENCRYPTION_KEY=`$(openssl rand -base64 32)
JWT_ISSUER=nestify
JWT_ACCESS_SECRET=`$(openssl rand -hex 48)
JWT_REFRESH_SECRET=`$(openssl rand -hex 48)
JWT_ACCESS_TTL=24h
JWT_REFRESH_TTL=14d
COOKIE_SECURE=true
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_AUTH=false
SMTP_STARTTLS=false
MAIL_FROM=no-reply@nestify.local
JAVA_OPTS=-Xms64m -Xmx224m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:+ExitOnOutOfMemoryError -Duser.timezone=UTC
EOF
  chmod 600 $RemoteDir/.env
  echo "CREATED_NEW_ENV"
else
  echo "EXISTING_ENV_KEPT"
fi
"@ -replace "`r`n", "`n"
ssh -i $SshKey $Server $initCmd
if ($LASTEXITCODE -ne 0) { Write-Err "Remote init failed"; exit 1 }
Write-OK "Thu muc va .env san sang"

# 4. Upload configs + Backend JAR
Write-Step "Uploading configs and backend JAR ($($JarFile.Name))..."
scp -i $SshKey (Join-Path $OracleDir "nginx.conf")         "${Server}:${RemoteDir}/nginx.conf"
scp -i $SshKey (Join-Path $OracleDir "Dockerfile.backend") "${Server}:${RemoteDir}/Dockerfile.backend"
scp -i $SshKey (Join-Path $OracleDir "docker-compose.yml") "${Server}:${RemoteDir}/docker-compose.yml"
scp -i $SshKey $JarFile.FullName                           "${Server}:${RemoteDir}/app.jar"
if ($LASTEXITCODE -ne 0) { Write-Err "Upload configs/JAR failed"; exit 1 }
Write-OK "Da upload configs va app.jar"

# 5. Upload Frontend dist
Write-Step "Uploading frontend dist..."
ssh -i $SshKey $Server "rm -rf $RemoteDir/dist/*"
scp -i $SshKey -r (Join-Path $FrontendDir "dist\*") "${Server}:${RemoteDir}/dist/"
if ($LASTEXITCODE -ne 0) { Write-Err "Upload dist failed"; exit 1 }
Write-OK "Da upload frontend dist"

# 6. Build runtime image & start containers
Write-Step "Starting Nestify stack on Oracle VM..."
ssh -i $SshKey $Server "cd $RemoteDir && docker compose up -d --build && docker image prune -f >/dev/null 2>&1"
if ($LASTEXITCODE -ne 0) { Write-Err "docker compose up failed"; exit 1 }
Write-OK "Nestify containers da khoi dong"

# 7. Status check
Write-Step "Checking container status..."
ssh -i $SshKey $Server "cd $RemoteDir && docker compose ps && free -h"

Write-Host "`n*** Deploy Nestify hoan tat! ***" -ForegroundColor Green
Write-Host "Truy cap: https://$Domain`n" -ForegroundColor Yellow
