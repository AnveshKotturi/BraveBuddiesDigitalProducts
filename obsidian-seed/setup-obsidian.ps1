<#
.SYNOPSIS
    Idempotent Windows PowerShell 5.1 setup for the centralized Obsidian memory vault,
    the Local REST API community plugin, and Antigravity/Gemini mcp-obsidian configs.

.DESCRIPTION
    1. Installs Obsidian via winget if not already installed.
    2. Stops any running Obsidian process before editing obsidian.json.
    3. Copies all .md seed notes from -SeedPath to -VaultPath without overwriting existing files.
    4. Downloads obsidian-local-rest-api release files into the vault plugin folder.
    5. Registers obsidian-local-rest-api in community-plugins.json (UTF-8 without BOM).
    6. Reuses existing API key from data.json or generates a 64-hex random key (never printed).
    7. Registers the vault in %APPDATA%\obsidian\obsidian.json.
    8. Updates both .gemini\config\mcp_config.json and .gemini\antigravity\mcp_config.json.
    9. Warms `uvx mcp-obsidian --help` and launches Obsidian.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File C:\Users\anves\Projects\brave-buddies\obsidian-seed\setup-obsidian.ps1
#>
[CmdletBinding()]
param(
    [string]$VaultPath = "C:\Users\anves\Projects\obsidian-memory",
    [string]$SeedPath  = "C:\Users\anves\Projects\brave-buddies\obsidian-seed"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Write-Utf8NoBom {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][string]$Text
    )
    $parent = Split-Path -Parent $Path
    if ($parent -and -not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Text, $encoding)
}

function ConvertTo-OrderedMap {
    param($InputObject)
    if ($null -eq $InputObject) { return $null }
    if ($InputObject -is [System.Collections.IDictionary]) {
        $map = [ordered]@{}
        foreach ($k in $InputObject.Keys) {
            $map[[string]$k] = ConvertTo-OrderedMap $InputObject[$k]
        }
        return $map
    }
    if ($InputObject -is [System.Management.Automation.PSCustomObject]) {
        $map = [ordered]@{}
        foreach ($prop in $InputObject.PSObject.Properties) {
            $map[[string]$prop.Name] = ConvertTo-OrderedMap $prop.Value
        }
        return $map
    }
    if (($InputObject -is [System.Collections.IEnumerable]) -and -not ($InputObject -is [string])) {
        $items = New-Object System.Collections.ArrayList
        foreach ($item in $InputObject) {
            [void]$items.Add((ConvertTo-OrderedMap $item))
        }
        return ,$items.ToArray()
    }
    return $InputObject
}

function Read-JsonMap {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) {
        return [ordered]@{}
    }
    $raw = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($raw)) {
        return [ordered]@{}
    }
    $parsed = ConvertFrom-Json -InputObject $raw
    $map = ConvertTo-OrderedMap $parsed
    if ($map -is [System.Collections.IDictionary]) {
        return $map
    }
    return [ordered]@{}
}

function New-RandomHex {
    param([int]$ByteLength = 32)
    $bytes = New-Object byte[] $ByteLength
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
    } finally {
        $rng.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace "-", "").ToLowerInvariant()
}

function Find-ObsidianExe {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\Obsidian\Obsidian.exe"),
        (Join-Path $env:LOCALAPPDATA "Obsidian\Obsidian.exe"),
        (Join-Path $env:ProgramFiles "Obsidian\Obsidian.exe")
    )
    if (${env:ProgramFiles(x86)}) {
        $candidates += (Join-Path ${env:ProgramFiles(x86)} "Obsidian\Obsidian.exe")
    }
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c)) { return $c }
    }
    $cmd = Get-Command obsidian -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) {
        return $cmd.Source
    }
    $regRoots = @(
        "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
        "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
    )
    foreach ($root in $regRoots) {
        $apps = Get-ItemProperty $root -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like "*Obsidian*" }
        foreach ($app in $apps) {
            foreach ($propName in @("InstallLocation", "DisplayIcon", "UninstallString")) {
                $val = $app.$propName
                if (-not $val) { continue }
                $clean = ($val -replace '"', '') -replace ',.*$', ''
                $clean = $clean.Trim()
                if (Test-Path -LiteralPath $clean -PathType Container) {
                    $exe = Join-Path $clean "Obsidian.exe"
                    if (Test-Path -LiteralPath $exe) { return $exe }
                }
                if ($clean -match 'Obsidian\.exe$') {
                    if (Test-Path -LiteralPath $clean) { return $clean }
                }
                if ($clean -match '^(.*?Obsidian\.exe)') {
                    if (Test-Path -LiteralPath $matches[1]) { return $matches[1] }
                }
            }
        }
    }
    return $null
}

# 1. Check / install Obsidian
$obsidianExe = Find-ObsidianExe
if (-not $obsidianExe) {
    Write-Host "[1/10] Obsidian not found in standard folders. Attempting install via winget..."
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if (-not $winget) {
        throw "Obsidian is not installed and 'winget' was not found on PATH. Install Obsidian from https://obsidian.md and re-run this script."
    }
    & winget install --id Obsidian.Obsidian -e --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -notin @(0, -1978335189, -1978335135)) {
        throw "winget failed to install Obsidian (exit code $LASTEXITCODE). Install Obsidian from https://obsidian.md and re-run this script."
    }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[1/10] Obsidian is already installed and up to date (winget exit code $LASTEXITCODE)."
    }
    $obsidianExe = Find-ObsidianExe
} else {
    Write-Host "[1/10] Obsidian installation detected at $obsidianExe."
}

# 2. Stop running Obsidian cleanly before editing obsidian.json
Write-Host "[2/10] Stopping any running Obsidian process..."
Stop-Process -Name Obsidian -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

# 3. Create vault and copy .md seed files recursively without overwriting user edits
if (-not (Test-Path -LiteralPath $SeedPath)) {
    throw "Seed folder not found: $SeedPath"
}
if (-not (Test-Path -LiteralPath $VaultPath)) {
    New-Item -ItemType Directory -Path $VaultPath -Force | Out-Null
}
$vaultFull = (Resolve-Path -LiteralPath $VaultPath).Path.TrimEnd('\', '/')
$seedFull  = (Resolve-Path -LiteralPath $SeedPath).Path.TrimEnd('\', '/')

$copied = 0
$skipped = 0
$mdFiles = Get-ChildItem -LiteralPath $seedFull -Filter "*.md" -Recurse -File
foreach ($file in $mdFiles) {
    $rel = $file.FullName.Substring($seedFull.Length).TrimStart('\', '/')
    $dst = Join-Path $vaultFull $rel
    $dstDir = Split-Path -Parent $dst
    if (-not (Test-Path -LiteralPath $dstDir)) {
        New-Item -ItemType Directory -Path $dstDir -Force | Out-Null
    }
    if (-not (Test-Path -LiteralPath $dst)) {
        Copy-Item -LiteralPath $file.FullName -Destination $dst
        $copied++
    } else {
        $skipped++
    }
}
Write-Host "[3/10] Seed notes synced to $vaultFull (copied: $copied, kept existing: $skipped)."

# 4. Download obsidian-local-rest-api latest release assets
$obsidianDir = Join-Path $vaultFull ".obsidian"
$pluginId    = "obsidian-local-rest-api"
$pluginDir   = Join-Path $obsidianDir "plugins\$pluginId"
if (-not (Test-Path -LiteralPath $pluginDir)) {
    New-Item -ItemType Directory -Path $pluginDir -Force | Out-Null
}

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$releaseBase = "https://github.com/coddingtonbear/obsidian-local-rest-api/releases/latest/download"
Write-Host "[4/10] Downloading $pluginId release assets..."
foreach ($asset in @("manifest.json", "main.js")) {
    $target = Join-Path $pluginDir $asset
    Invoke-WebRequest -Uri "$releaseBase/$asset" -OutFile $target -UseBasicParsing
}
try {
    $stylesTarget = Join-Path $pluginDir "styles.css"
    Invoke-WebRequest -Uri "$releaseBase/styles.css" -OutFile $stylesTarget -UseBasicParsing
} catch {
    $resp = $null
    if ($_.Exception -and ($_.Exception.PSObject.Properties.Name -contains "Response")) {
        $resp = $_.Exception.Response
    }
    if ($resp -and ([int]$resp.StatusCode -eq 404)) {
        Write-Host "       styles.css not present in release (404) - continuing."
    } else {
        Write-Host "       Optional styles.css download skipped ($($_.Exception.Message))."
    }
}

# 5. Update .obsidian\community-plugins.json (UTF-8 no BOM, always a JSON array)
$communityPluginsPath = Join-Path $obsidianDir "community-plugins.json"
$plugins = New-Object System.Collections.ArrayList
if (Test-Path -LiteralPath $communityPluginsPath) {
    $rawPlugins = [System.IO.File]::ReadAllText($communityPluginsPath, [System.Text.Encoding]::UTF8)
    if (-not [string]::IsNullOrWhiteSpace($rawPlugins)) {
        $parsedPlugins = ConvertFrom-Json -InputObject $rawPlugins
        foreach ($p in @($parsedPlugins)) {
            if (-not [string]::IsNullOrWhiteSpace([string]$p) -and -not $plugins.Contains([string]$p)) {
                [void]$plugins.Add([string]$p)
            }
        }
    }
}
if (-not $plugins.Contains($pluginId)) {
    [void]$plugins.Add($pluginId)
}
$pluginsArray = @($plugins.ToArray())
$pluginsJson = ConvertTo-Json -InputObject $pluginsArray -Depth 5
Write-Utf8NoBom -Path $communityPluginsPath -Text $pluginsJson
Write-Host "[5/10] Updated community-plugins.json ($($pluginsArray.Count) plugin(s))."

# 6. Configure obsidian-local-rest-api data.json (reuse existing apiKey or generate 64-hex key; never print key)
$pluginDataPath = Join-Path $pluginDir "data.json"
$pluginData = Read-JsonMap -Path $pluginDataPath
$apiKey = $null
if ($pluginData.Contains("apiKey") -and -not [string]::IsNullOrWhiteSpace([string]$pluginData["apiKey"])) {
    $apiKey = [string]$pluginData["apiKey"]
    Write-Host "[6/10] Reusing existing Local REST API key from data.json."
} else {
    $apiKey = New-RandomHex -ByteLength 32
    Write-Host "[6/10] Generated new 64-hex Local REST API key in data.json."
}
$pluginData["port"]                 = 27124
$pluginData["insecurePort"]         = 27123
$pluginData["enableInsecureServer"] = $false
$pluginData["enableSecureServer"]   = $true
$pluginData["bindingHost"]          = "127.0.0.1"
$pluginData["apiKey"]               = $apiKey
Write-Utf8NoBom -Path $pluginDataPath -Text (ConvertTo-Json -InputObject $pluginData -Depth 10)

# 7. Register vault in %APPDATA%\obsidian\obsidian.json
$obsidianJsonPath = Join-Path $env:APPDATA "obsidian\obsidian.json"
$obsidianCfg = Read-JsonMap -Path $obsidianJsonPath
if (-not $obsidianCfg.Contains("vaults") -or -not ($obsidianCfg["vaults"] -is [System.Collections.IDictionary])) {
    $obsidianCfg["vaults"] = [ordered]@{}
}
$vaults = $obsidianCfg["vaults"]
$existingVaultId = $null
foreach ($vid in $vaults.Keys) {
    $entry = $vaults[$vid]
    if (($entry -is [System.Collections.IDictionary]) -and $entry.Contains("path")) {
        $entryPath = ([string]$entry["path"]).TrimEnd('\', '/')
        if ($entryPath -ieq $vaultFull) {
            $existingVaultId = $vid
            break
        }
    }
}
$nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
if ($existingVaultId) {
    $vaults[$existingVaultId]["path"] = $vaultFull
    $vaults[$existingVaultId]["ts"]   = $nowMs
    $vaults[$existingVaultId]["open"] = $true
} else {
    do {
        $newVaultId = New-RandomHex -ByteLength 8
    } while ($vaults.Contains($newVaultId))
    $vaults[$newVaultId] = [ordered]@{
        path = $vaultFull
        ts   = $nowMs
        open = $true
    }
}
Write-Utf8NoBom -Path $obsidianJsonPath -Text (ConvertTo-Json -InputObject $obsidianCfg -Depth 10)
Write-Host "[7/10] Registered vault in $obsidianJsonPath."

# 8. Update BOTH Gemini and Antigravity mcp_config.json files (preserving existing servers like claude-mem)
$mcpConfigPaths = @(
    (Join-Path $env:USERPROFILE ".gemini\config\mcp_config.json"),
    (Join-Path $env:USERPROFILE ".gemini\antigravity\mcp_config.json")
)
foreach ($mcpPath in $mcpConfigPaths) {
    $mcpCfg = Read-JsonMap -Path $mcpPath
    if (-not $mcpCfg.Contains("mcpServers") -or -not ($mcpCfg["mcpServers"] -is [System.Collections.IDictionary])) {
        $mcpCfg["mcpServers"] = [ordered]@{}
    }
    $mcpCfg["mcpServers"]["obsidian"] = [ordered]@{
        command = "uvx"
        args    = @("mcp-obsidian")
        env     = [ordered]@{
            OBSIDIAN_API_KEY  = $apiKey
            OBSIDIAN_HOST     = "127.0.0.1"
            OBSIDIAN_PORT     = "27124"
            OBSIDIAN_PROTOCOL = "https"
        }
    }
    Write-Utf8NoBom -Path $mcpPath -Text (ConvertTo-Json -InputObject $mcpCfg -Depth 10)
}
Write-Host "[8/10] Updated MCP configs (.gemini\config and .gemini\antigravity)."

# 9. Warm uvx mcp-obsidian cache (non-fatal)
$uvxCmd = Get-Command uvx -ErrorAction SilentlyContinue
if ($uvxCmd) {
    Write-Host "[9/10] Warming uvx mcp-obsidian..."
    try {
        & uvx mcp-obsidian --help *> $null
    } catch {
        # Non-fatal warmup failure
    }
} else {
    Write-Host "[9/10] 'uvx' not found on PATH - skipping mcp-obsidian warmup."
}

# 10. Launch Obsidian and print concise next steps
if ($obsidianExe -and (Test-Path -LiteralPath $obsidianExe)) {
    Write-Host "[10/10] Starting Obsidian..."
    Start-Process -FilePath $obsidianExe
} else {
    Write-Host "[10/10] Launching Obsidian via obsidian:// protocol..."
    try {
        Start-Process "obsidian://"
    } catch {
        Write-Host "[10/10] Obsidian executable not found at default path; launch Obsidian manually."
    }
}

Write-Host ""
Write-Host "Setup complete! Next steps:"
Write-Host "  1. In Obsidian, click 'Trust author and enable plugins' when prompted."
Write-Host "  2. In Antigravity, open Additional Options (...) > MCP Servers and refresh."
Write-Host "  3. If Obsidian regenerates the Local REST API key on first trust, re-run this script once to resync both MCP configs."
