# Registers Prime Code's bundled OpenCode plugins in the user's global config.
# Existing entries for these plugins are re-pointed at the bundled copies so
# updates pick up the current plugin fixes; other settings are left alone.
[CmdletBinding()]
param(
    [string]$PluginsDir = '',
    [string]$ConfigPath = ''
)

$ErrorActionPreference = 'Stop'

if (-not $PluginsDir) { $PluginsDir = $PSScriptRoot }
if (-not $ConfigPath) {
    $homeDir = $env:USERPROFILE
    if (-not $homeDir) { $homeDir = [Environment]::GetFolderPath('UserProfile') }
    $ConfigPath = Join-Path $homeDir '.config\opencode\opencode.json'
}

function ConvertTo-ForwardPath([string]$Path) {
    return ($Path -replace '\\', '/').TrimEnd('/')
}

function Get-PackagePath($Entry) {
    if ($Entry -is [string]) { return [string]$Entry }
    if ($null -ne $Entry -and $null -ne $Entry.PSObject.Properties['package']) {
        return [string]$Entry.package
    }
    return ''
}

function Set-PackagePath($Entry, [string]$Package) {
    if ($Entry -is [string]) { return $Package }
    if ($null -ne $Entry -and $null -ne $Entry.PSObject.Properties['package']) {
        $Entry.package = $Package
    }
    return $Entry
}

$entries = @(
    [pscustomobject]@{
        Key     = 'freebuff-opencode-plugin'
        Package = (ConvertTo-ForwardPath (Join-Path $PluginsDir 'freebuff-opencode-plugin\.opencode\plugins\freebuff'))
    }
)
$entries = @($entries | Where-Object { Test-Path -LiteralPath $_.Package -PathType Container })
if ($entries.Count -eq 0) { exit 0 }

$config = $null
if (Test-Path -LiteralPath $ConfigPath -PathType Leaf) {
    $raw = [IO.File]::ReadAllText($ConfigPath)
    if ($raw.Trim().Length -gt 0) {
        $config = $raw | ConvertFrom-Json
    }
}
if ($null -eq $config) {
    $config = [pscustomobject]@{}
}

$changed = $false
$plugins = @()
$hasPlugins = $null -ne $config.PSObject.Properties['plugins'] -and $null -ne $config.plugins
if ($hasPlugins) {
    $plugins = @($config.plugins)
}

# Antigravity (opencode-agy) is no longer bundled; drop entries pointing at it.
if ($hasPlugins) {
    $kept = @()
    foreach ($plugin in $plugins) {
        $value = Get-PackagePath $plugin
        if ($value -and $value.Replace('\', '/').IndexOf('opencode-agy', [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            $changed = $true
            continue
        }
        $kept += $plugin
    }
    $plugins = $kept
}

foreach ($entry in $entries) {
    $matchIndex = -1
    for ($i = 0; $i -lt $plugins.Count; $i++) {
        $value = Get-PackagePath $plugins[$i]
        if ($value -and $value.Replace('\', '/').IndexOf($entry.Key, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            $matchIndex = $i
            break
        }
    }

    if ($matchIndex -ge 0) {
        $current = Get-PackagePath $plugins[$matchIndex]
        if ($current.Replace('\', '/').TrimEnd('/') -ne $entry.Package) {
            $plugins[$matchIndex] = Set-PackagePath $plugins[$matchIndex] $entry.Package
            $changed = $true
        }
        continue
    }

    $plugins += [pscustomobject]@{
        package = $entry.Package
        options = [pscustomobject]@{}
    }
    $changed = $true
}

if (-not $changed) { exit 0 }

if ($null -ne $config.PSObject.Properties['plugins']) {
    $config.plugins = $plugins
} else {
    $config | Add-Member -NotePropertyName 'plugins' -NotePropertyValue $plugins
}

$dir = Split-Path -Parent $ConfigPath
if ($dir -and -not (Test-Path -LiteralPath $dir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
}
if (Test-Path -LiteralPath $ConfigPath -PathType Leaf) {
    Copy-Item -LiteralPath $ConfigPath -Destination ($ConfigPath + '.bak-primecode') -Force
}
$json = $config | ConvertTo-Json -Depth 100
[IO.File]::WriteAllText($ConfigPath, ($json + [Environment]::NewLine), (New-Object System.Text.UTF8Encoding($false)))
exit 0
