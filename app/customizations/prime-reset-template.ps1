$ErrorActionPreference = 'Stop'
__READY_LINE__try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { $Host.UI.RawUI.WindowTitle = 'Prime Code  |  usage reset' } catch {}
Clear-Host

# Single-flight mutex: never let two reset scripts run concurrently and clobber WARP/proxy state.
$script:resetMutex = $null
$script:hasResetMutex = $false
try {
  $createdNew = $false
  $script:resetMutex = New-Object System.Threading.Mutex($false, 'Local\PrimeCodeUsageResetMutex', [ref]$createdNew)
  $script:hasResetMutex = $script:resetMutex.WaitOne(0, $false)
} catch {
  $script:hasResetMutex = $true
}
if (-not $script:hasResetMutex) {
  try { Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue } catch {}
  exit 0
}

$script:uiStep = 0

function Write-UiBox([string]$Label, [string]$Color = 'Gray') {
  $pad = 58 - $Label.Length
  if ($pad -lt 0) { $pad = 0 }
  Write-Host '  | ' -ForegroundColor DarkGray -NoNewline
  Write-Host ($Label + (' ' * $pad)) -ForegroundColor $Color -NoNewline
  Write-Host ' |' -ForegroundColor DarkGray
}

Write-Host ''
Write-Host ('  +' + ('=' * 60) + '+') -ForegroundColor Green
Write-UiBox ''
Write-Host '  | ' -ForegroundColor DarkGray -NoNewline
Write-Host '  PRIME ' -ForegroundColor White -NoNewline
Write-Host 'CODE' -ForegroundColor Green -NoNewline
Write-Host ((' ' * (58 - 12)) + ' |') -ForegroundColor DarkGray
Write-UiBox '  USAGE RESET  /  fresh route, fresh session' 'Gray'
Write-UiBox ''
Write-Host ('  +' + ('=' * 60) + '+') -ForegroundColor Green
Write-Host ''

$automatic = __AUTO__
$statusFile = __STATUS__
$probeCli = __PROBE__
$warpPort = __PORT__
$maxRouteAttempts = 20
$warpFallbackAfter = 5
$maxBypassAttempts = 20
# Reference implementation for the PowerShell port below (not executed, no Node.js needed):
#   root:   C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed
#   plugin: C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\plugin\index.js
#   panel:  C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\panel
$bypassRoot = 'C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed'
$bypassPluginDir = 'C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\plugin'
$bypassPluginJs = 'C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\plugin\index.js'
$bypassPanelDir = 'C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\panel'
$bypassDataDir = Join-Path $env:LOCALAPPDATA 'PrimeCode\opencode-bypass'
$bypassProxySources = @(
  'https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt',
  'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
  'https://raw.githubusercontent.com/clarketm/proxy-list/master/proxy-list-raw.txt',
  'https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=text&protocol=http',
  'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/http/data.txt',
  'https://raw.githubusercontent.com/proxmint/free-proxy-list/main/proxies/http.txt',
  'https://raw.githubusercontent.com/solproxy/sol-free-proxy-list/main/http.txt',
  'https://raw.githubusercontent.com/FusionProxies/free-proxy-list/main/proxies/http.txt',
  'https://raw.githubusercontent.com/gproxynet/free-proxy-list/main/http.txt',
  'https://raw.githubusercontent.com/maximilianfeix/free-proxy-list/main/http.txt',
  'https://raw.githubusercontent.com/proxio-io/proxy-list/main/http.txt',
  'https://raw.githubusercontent.com/VPSLabCloud/VPSLab-Free-Proxy-List/main/http_all.txt',
  'https://raw.githubusercontent.com/MrMarble/proxy-list/main/http.txt',
  'https://cdn.jsdelivr.net/gh/proxyscrape/free-proxy-list@main/proxies/protocols/http/data.txt',
  'https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/protocols/http/data.txt',
  'https://raw.githubusercontent.com/MADEVAL/free-proxy-list/main/http.txt',
  'https://api.proxyscraper.com/v1/http.txt'
)
$proxy = ''
$proxied = $false
$useLocalProxy = $false
$warpCli = ''
$tlsBypass = $false

$stateRoot = $env:XDG_STATE_HOME
if (-not $stateRoot) {
  $stateRoot = Join-Path $env:USERPROFILE '.local\state'
}
$resetMarker = Join-Path (Join-Path $stateRoot 'opencode') 'primecode-usage-reset'

# The login ticket rides the env from the app, then gets lifted out so no child inherits a stale
# identity; only the probe gets it back as PRIMECODE_ACCOUNT_TOKEN.
$probeToken = $env:PRIMECODE_PROBE_TOKEN
Remove-Item Env:PRIMECODE_PROBE_TOKEN -ErrorAction SilentlyContinue

$logDir = Join-Path $env:LOCALAPPDATA 'PrimeCode'
if (-not (Test-Path -LiteralPath $logDir)) {
  try { New-Item -ItemType Directory -Path $logDir -Force | Out-Null } catch {}
}
$resetLog = Join-Path $logDir 'reset.log'

# Keep a transcript for reviewing overnight automatic resets; a manual run keeps its console instead.
$transcript = $null
if ($automatic) {
  try {
    $transcript = Join-Path $env:TEMP ('primecode-reset-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
    Start-Transcript -Path $transcript -ErrorAction Stop | Out-Null
  } catch {
    $transcript = $null
  }
}

function Add-ResetLog([string]$line) {
  try { Add-Content -LiteralPath $resetLog -Value ((Get-Date).ToString('o') + ' ' + $line) } catch {}
}

function Step($text) {
  $script:uiStep = [int]$script:uiStep + 1
  $tag = '[' + $script:uiStep.ToString('00') + ']'
  Write-Host '  ' -NoNewline
  Write-Host $tag -ForegroundColor Yellow -NoNewline
  Write-Host (' ' + $text) -ForegroundColor Gray
  Add-ResetLog ('step ' + $text)
}

function Ok($text) {
  Write-Host '  + ' -ForegroundColor Green -NoNewline
  Write-Host $text -ForegroundColor Green
  Add-ResetLog ('ok ' + $text)
}

function Bad($text) {
  Write-Host '  ! ' -ForegroundColor Red -NoNewline
  Write-Host $text -ForegroundColor Red
  Add-ResetLog ('fail ' + $text)
}

function Get-TraceInfo($request, $Proxy) {
  try {
    if ($Proxy) {
      $content = (Invoke-WebRequest @request -Proxy $Proxy).Content
    } else {
      $content = (Invoke-WebRequest @request).Content
    }
  } catch {
    return $null
  }

  $ip = $null
  $warp = $null
  foreach ($line in ($content -split '\r?\n')) {
    if ($line -match '^ip=(.+)$') { $ip = $Matches[1].Trim() }
    elseif ($line -match '^warp=(.+)$') { $warp = $Matches[1].Trim() }
  }

  if (-not $ip) { return $null }
  return @{ Ip = $ip; Warp = $warp }
}

function Get-Trace($request, $Proxy) {
  $info = Get-TraceInfo $request $Proxy
  if ($info) { return $info.Ip }
  return $null
}

function TraceIp {
  $request = @{
    UseBasicParsing = $true
    Uri = 'https://www.cloudflare.com/cdn-cgi/trace'
    TimeoutSec = 8
  }

  if ($proxy) {
    return (Get-Trace $request $proxy)
  }

  return (Get-Trace $request)
}

# Free usage is what actually matters, and the address is only a proxy for it: a fresh exit still
# answers "free usage limit" on some addresses, so a changed address alone is not a reset. This asks a
# real client, in an isolated data directory, whether the model answers; the route is kept only on
# an address where it will work. Raw HTTP probes disagree with real clients.
function TestUsage {
  if (-not $probeCli -or -not (Test-Path -LiteralPath $probeCli -PathType Leaf)) {
    return $null
  }

  $root = Join-Path $env:TEMP 'primecode-usage-probe'

  foreach ($directory in @('data', 'config', 'state', 'cache')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $root $directory) | Out-Null
  }

  $saved = @{
    XDG_DATA_HOME = $env:XDG_DATA_HOME
    XDG_CONFIG_HOME = $env:XDG_CONFIG_HOME
    XDG_STATE_HOME = $env:XDG_STATE_HOME
    XDG_CACHE_HOME = $env:XDG_CACHE_HOME
    HTTP_PROXY = $env:HTTP_PROXY
    HTTPS_PROXY = $env:HTTPS_PROXY
    PRIMECODE_PROXY = $env:PRIMECODE_PROXY
    NO_PROXY = $env:NO_PROXY
    PRIMECODE_ACCOUNT_TOKEN = $env:PRIMECODE_ACCOUNT_TOKEN
    NODE_TLS_REJECT_UNAUTHORIZED = $env:NODE_TLS_REJECT_UNAUTHORIZED
    ALLOW_INSECURE_TLS = $env:ALLOW_INSECURE_TLS
  }

  $env:XDG_DATA_HOME = Join-Path $root 'data'
  $env:XDG_CONFIG_HOME = Join-Path $root 'config'
  $env:XDG_STATE_HOME = Join-Path $root 'state'
  $env:XDG_CACHE_HOME = Join-Path $root 'cache'

  # The probe decides whether the new route actually works, so it has to cross the same route the
  # app will use. Without this it leaves direct and reports a limit that is not there.
  # Windows environment variables are case-insensitive, so one spelling sets both.
  if ($script:proxy) {
    $env:HTTP_PROXY = $script:proxy
    $env:HTTPS_PROXY = $script:proxy
    $env:PRIMECODE_PROXY = $script:proxy
    $env:NO_PROXY = (@($env:NO_PROXY, '127.0.0.1', 'localhost', '::1') | Where-Object { $_ } | ForEach-Object { $_.Trim() } | Where-Object { $_ } | Select-Object -Unique) -join ','
  }

  if ($script:tlsBypass) {
    $env:NODE_TLS_REJECT_UNAUTHORIZED = '0'
    $env:ALLOW_INSECURE_TLS = '1'
  }

  if ($script:probeToken) {
    $env:PRIMECODE_ACCOUNT_TOKEN = $script:probeToken
  }

  try {
    # Bounded on purpose: a wedged probe must not stall the reset console forever.
    # ProcessStartInfo rather than Start-Process because redirection loses ExitCode there.
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $probeCli
    $start.Arguments = 'run --standalone --model opencode/deepseek-v4.1-flash-free "Reply with exactly PC_OK and nothing else."'
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $start
    $null = $process.Start()
    try { $process.StandardInput.Close() } catch {}

    $stdout = $process.StandardOutput.ReadToEndAsync()
    $stderr = $process.StandardError.ReadToEndAsync()

    if (-not $process.WaitForExit(45000)) {
      # Kill only the timed-out probe tree; Prime Code and its live engine stay running.
      try { & taskkill.exe /PID $process.Id /T /F 2>$null | Out-Null } catch {}
      try { $process.Kill() } catch {}
      return $null
    }

    $code = $process.ExitCode
    $text = $stdout.Result + [Environment]::NewLine + $stderr.Result
  } catch {
    return $null
  } finally {
    foreach ($name in $saved.Keys) {
      if ($saved[$name]) {
        Set-Item -Path ('Env:' + $name) -Value $saved[$name]
      } else {
        Remove-Item -Path ('Env:' + $name) -ErrorAction SilentlyContinue
      }
    }
  }

  if ($text -match 'Free usage limit|FreeUsageLimitError|free usage limit') {
    return $false
  }

  if ($code -eq 0 -and $text -match 'PC_OK') {
    return $true
  }

  return $null
}

# Two clean answers, not one: an exit on the edge of a window can answer a single request and then
# refuse the next. Limited answers in between do not erase the successes. An unverifiable probe returns
# null so the caller keeps the old address-change-only behaviour instead of burning routes.
function ConfirmUsage {
  $successes = 0

  for ($attempt = 1; $attempt -le 3; $attempt++) {
    $result = TestUsage

    if ($result -eq $null) {
      return $null
    }

    if ($result) {
      $successes = $successes + 1
      if ($successes -ge 2) { return $true }
      continue
    }

    if ($successes -eq 0) { Step 'still limited here...' }
  }

  return $false
}

# The proxy client is a fixed install path on Windows; PATH is the fallback for a portable copy.
function FindProxyClient {
  foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
    if (-not $root) { continue }

    $candidate = Join-Path $root 'Cloudflare\Cloudflare WARP\warp-cli.exe'

    if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
  }

  $command = Get-Command 'warp-cli.exe' -ErrorAction SilentlyContinue

  if ($command) { return $command.Source }

  return ''
}

# Exit codes are unreliable here and every answer is text, so the caller reads the text instead.
function ProxyClient($arguments) {
  return ((& $warpCli $arguments 2>&1 | Out-String).Trim())
}

function ProxyTraceInfo([int]$seconds) {
  $proxy = 'http://127.0.0.1:' + $warpPort
  return (Get-TraceInfo @{ UseBasicParsing = $true; Uri = 'https://www.cloudflare.com/cdn-cgi/trace'; TimeoutSec = $seconds } $proxy)
}

function ProxyTrace([int]$seconds) {
  $info = ProxyTraceInfo $seconds
  if (-not $info -or $info.Warp -notin @('on', 'plus')) { return $null }
  return $info.Ip
}

function WaitProxy([string]$away, [int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)

  while ((Get-Date) -lt $deadline) {
    if ($script:useLocalProxy) {
      $info = ProxyTraceInfo 10
      if ($info -and ($info.Warp -in @('on', 'plus')) -and $info.Ip -and $info.Ip -ne $away) {
        return $info.Ip
      }
    } else {
      $info = Get-TraceInfo @{ UseBasicParsing = $true; Uri = 'https://www.cloudflare.com/cdn-cgi/trace'; TimeoutSec = 10 }
      if ($info -and ($info.Warp -in @('on', 'plus')) -and $info.Ip -and $info.Ip -ne $away) {
        return $info.Ip
      }
    }

    Start-Sleep -Milliseconds 1500
  }

  return $null
}

function Get-WarpProtocol {
  $settings = ProxyClient @('settings')
  if ($settings -match '(?i)WARP tunnel protocol:\s*(\w+)') { return $Matches[1] }
  return ''
}

# `warp-cli` reports success before the tunnel actually carries traffic, so poll the client's own
# status until it reads Connected instead of trusting the exit code of `connect`. Newer clients
# print "Status update: Connected" rather than a bare "Connected" first line.
function Get-WarpStatus {
  $out = ProxyClient @('status')
  if ($out -match '(?im)^\s*Status update:\s*(.+)$') { return $Matches[1].Trim() }
  if ($out -match '(?im)^\s*(\S.*)$') { return $Matches[1].Trim() }
  return $out
}

function Wait-WarpConnected([int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)

  while ((Get-Date) -lt $deadline) {
    if ((Get-WarpStatus) -match '^Connected') {
      Start-Sleep -Milliseconds 700
      return $true
    }
    Start-Sleep -Milliseconds 700
  }

  return $false
}

# The "Connecting... 26%" hang is MASQUE / Happy Eyeballs failing to establish QUIC through a
# TLS-inspecting firewall or a UDP-blocked network. WireGuard over UDP 2408 (or its TCP
# fallback) is the reliable path; proxy mode on 127.0.0.1:<warpPort> lets the trace verify real
# traffic instead of trusting the client's status. If it connects without passing traffic, the
# registration is renewed and retried (ported from arcode egress-bridge fixWarp).
function Repair-Warp {
  $null = ProxyClient @('disconnect')
  $null = ProxyClient @('mode', 'proxy')
  $null = ProxyClient @('proxy', 'port', [string]$warpPort)
  $null = ProxyClient @('tunnel', 'endpoint', 'reset')
  $null = ProxyClient @('tunnel', 'protocol', 'set', 'WireGuard')
  $null = ProxyClient @('connect')
  if (-not (Wait-WarpConnected 15)) {
    Step 'WireGuard did not connect; trying MASQUE...'
    $null = ProxyClient @('disconnect')
    $null = ProxyClient @('tunnel', 'protocol', 'set', 'MASQUE')
    $null = ProxyClient @('connect')
    if (-not (Wait-WarpConnected 15)) { return $false }
  }

  $settings = ProxyClient @('settings')
  $script:useLocalProxy = ($settings -match ('WarpProxy on port ' + $warpPort))
  if (-not $script:useLocalProxy) { return $false }

  $verified = ProxyTraceInfo 12
  if ($verified -and $verified.Warp -eq 'on') { return $true }

  # Connected without traffic: reissue the registration and retry.
  Step 'WARP connected without traffic; renewing registration...'
  $null = ProxyClient @('registration', 'delete')
  $null = ProxyClient @('registration', 'new')
  $null = ProxyClient @('disconnect')
  $null = ProxyClient @('connect')
  if (-not (Wait-WarpConnected 18)) { return $false }

  $second = ProxyTraceInfo 12
  return [bool]($second -and $second.Warp -eq 'on')
}

# The Cloudflare One Client (WARP) has to be running before the CLI can rotate anything:
# start the service if needed, open the desktop client minimized when it is not already up,
# and give the daemon a short window to answer before the proxy calls begin.
function Start-OneClient {
  if (Get-Process -Name 'Cloudflare WARP' -ErrorAction SilentlyContinue) { return }

  try {
    $service = Get-Service -Name 'CloudflareWARP' -ErrorAction SilentlyContinue
    if ($service -and $service.Status -ne 'Running') {
      Start-Service -Name 'CloudflareWARP' -ErrorAction SilentlyContinue
    }
  } catch {}

  $client = ''
  if ($warpCli) {
    $candidate = Join-Path (Split-Path -Parent $warpCli) 'Cloudflare WARP.exe'
    if (Test-Path -LiteralPath $candidate -PathType Leaf) { $client = $candidate }
  }

  if (-not $client) {
    foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
      if (-not $root) { continue }
      $candidate = Join-Path $root 'Cloudflare\Cloudflare WARP\Cloudflare WARP.exe'
      if (Test-Path -LiteralPath $candidate -PathType Leaf) { $client = $candidate; break }
    }
  }

  if ($client) {
    try {
      Start-Process -FilePath $client -WindowStyle Minimized -ErrorAction SilentlyContinue
    } catch {}
  }

  if (-not $warpCli) { return }

  for ($attempt = 0; $attempt -lt 15; $attempt++) {
    Start-Sleep -Milliseconds 1000
    if (Get-Process -Name 'Cloudflare WARP' -ErrorAction SilentlyContinue) {
      if (ProxyClient @('settings')) { return }
    }
  }
}

# Prefer local proxy mode so only the app and probe cross the tunnel; if the WARP desktop GUI
# keeps the client in full-tunnel Warp mode, fall back to rotating the active Warp tunnel directly.
function PrepareProxy {
  if (-not $warpCli) { throw 'the local proxy is not installed on this machine.' }

  $settings = ProxyClient @('settings')
  if ($settings -notmatch ('WarpProxy on port ' + $warpPort)) {
    $null = ProxyClient @('disconnect')
    $null = ProxyClient @('mode', 'proxy')
    $null = ProxyClient @('proxy', 'port', [string]$warpPort)
    Start-Sleep -Milliseconds 300
    $settings = ProxyClient @('settings')
  }

  if ($settings -match ('WarpProxy on port ' + $warpPort)) {
    $script:useLocalProxy = $true
  } else {
    $script:useLocalProxy = $false
  }
}

# Ported from arcode rotate-ip.ps1 + egress-bridge: warp (disconnect/reconnect), warp-flip
# (MASQUE <-> WireGuard), fix-warp (Repair-Warp), and warp-new (fresh registration).
function Invoke-WarpFlip {
  if (-not $warpCli) { return $false }
  $protocol = Get-WarpProtocol
  if (-not $protocol) { $protocol = 'WireGuard' }
  $next = if ($protocol -ieq 'MASQUE') { 'WireGuard' } else { 'MASQUE' }
  Step ('flipping WARP protocol (' + $protocol + ' -> ' + $next + ')...')
  $null = ProxyClient @('tunnel', 'protocol', 'set', $next)
  $null = ProxyClient @('disconnect')
  Start-Sleep -Milliseconds 700
  $null = ProxyClient @('connect')
  if (-not (Wait-WarpConnected 20)) {
    Step ('protocol ' + $next + ' did not connect; restoring ' + $protocol + '...')
    $null = ProxyClient @('tunnel', 'protocol', 'set', $protocol)
    $null = ProxyClient @('disconnect')
    $null = ProxyClient @('connect')
    $null = Wait-WarpConnected 15
    return $false
  }
  $info = ProxyTraceInfo 10
  if (-not $info -or $info.Warp -ne 'on') {
    Step ('protocol ' + $next + ' passed no traffic; restoring ' + $protocol + '...')
    $null = ProxyClient @('tunnel', 'protocol', 'set', $protocol)
    $null = ProxyClient @('disconnect')
    $null = ProxyClient @('connect')
    $null = Wait-WarpConnected 15
    return $false
  }
  return $true
}

function Invoke-WarpNewIdentity {
  if (-not $warpCli) { return $null }
  Step 'renewing the tunnel registration (warp-new)...'
  $null = ProxyClient @('disconnect')
  $null = ProxyClient @('registration', 'delete')
  $null = ProxyClient @('registration', 'new')
  PrepareProxy
  $null = ProxyClient @('connect')
  if (-not (Wait-WarpConnected 22)) { return $null }
  $fresh = ProxyTraceInfo 12
  if ($fresh -and $fresh.Warp -eq 'on') { return $fresh.Ip }
  return $null
}

function RotateProxy([string]$away) {
  Start-OneClient
  PrepareProxy

  # A stalled "Connecting... 26%" tunnel cannot rotate; repair it with WireGuard first.
  $status = Get-WarpStatus
  if ($status -notmatch '^Connected' -or $status -match 'connecting|26%') {
    Step 'tunnel is stuck (Connecting... 26%); repairing with WireGuard...'
    if (-not (Repair-Warp)) { return (WaitProxy $away 12) }
    return (WaitProxy $away 12)
  }

  $beforeInfo = ProxyTraceInfo 8
  $beforeIp = if ($beforeInfo -and $beforeInfo.Warp -eq 'on') { $beforeInfo.Ip } elseif ($away) { $away } else { $null }

  if (-not (Invoke-WarpFlip)) {
    if (-not (Repair-Warp)) {
      return (Invoke-WarpNewIdentity)
    }
  }

  $afterInfo = ProxyTraceInfo 10
  if (-not $afterInfo -or $afterInfo.Warp -ne 'on') {
    if (-not (Repair-Warp)) { return (Invoke-WarpNewIdentity) }
    $afterInfo = ProxyTraceInfo 10
    if (-not $afterInfo -or $afterInfo.Warp -ne 'on') { return (Invoke-WarpNewIdentity) }
  }

  if ($beforeIp -and $beforeIp -eq $afterInfo.Ip) {
    # The tunnel is healthy but the exit did not move: renew the registration for a fresh one.
    $freshIp = Invoke-WarpNewIdentity
    if ($freshIp) { return $freshIp }
  }

  return $afterInfo.Ip
}

# Ported from arcode rotate-ip.ps1: Tor rotation fallback (SocksPort 9150, ControlPort 9151,
# HTTPTunnelPort 9152 so Node/Electron/PowerShell can route over http://127.0.0.1:9152 directly).
$torSocksPort = 9150
$torControlPort = 9151
$torHttpPort = 9152

function Test-LocalTcpPort([int]$Port) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $iar.AsyncWaitHandle.WaitOne(400, $false)) { return $false }
    $client.EndConnect($iar)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Get-TorPaths {
  $torHome = Join-Path $env:LOCALAPPDATA 'PrimeCode\tor'
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\ai.primecode.desktop\resources\tor\tor.exe'),
    (Join-Path $torHome 'tor.exe'),
    (Join-Path $env:USERPROFILE 'Desktop\Tor Browser\Browser\TorBrowser\Tor\tor.exe'),
    (Join-Path $env:LOCALAPPDATA 'Tor Browser\Browser\TorBrowser\Tor\tor.exe')
  )
  $torExe = $null
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { $torExe = $c; break }
  }
  if (-not $torExe) {
    $cmd = Get-Command 'tor.exe' -ErrorAction SilentlyContinue
    if ($cmd) { $torExe = $cmd.Source }
  }
  $geoIp = $null
  if ($torExe) {
    $g = Join-Path (Split-Path -Parent $torExe) 'geoip'
    if (Test-Path -LiteralPath $g -PathType Leaf) { $geoIp = $g }
  }
  $dataDir = Join-Path $torHome 'data'
  return @{
    Home   = $torHome
    Exe    = $torExe
    GeoIp  = $geoIp
    Data   = $dataDir
    Rc     = (Join-Path $torHome 'torrc')
    Cookie = (Join-Path $dataDir 'control_auth_cookie')
    Log    = (Join-Path $torHome 'tor.log')
  }
}

function Start-TorIfNeeded {
  $httpUp = Test-LocalTcpPort $torHttpPort
  $controlUp = Test-LocalTcpPort $torControlPort
  if ($httpUp -and $controlUp) { return 'already running' }

  $paths = Get-TorPaths
  if (-not $paths.Exe) { return $null }

  New-Item -ItemType Directory -Force -Path $paths.Home, $paths.Data | Out-Null
  $lines = @(
    ('SocksPort 127.0.0.1:' + $torSocksPort),
    ('HTTPTunnelPort 127.0.0.1:' + $torHttpPort),
    ('ControlPort 127.0.0.1:' + $torControlPort),
    'CookieAuthentication 1',
    ('DataDirectory "' + $paths.Data + '"'),
    ('Log notice file "' + $paths.Log + '"'),
    'ClientOnly 1',
    'AvoidDiskWrites 1'
  )
  if ($paths.GeoIp) { $lines += ('GeoIPFile "' + $paths.GeoIp + '"') }
  [System.IO.File]::WriteAllText($paths.Rc, (($lines -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding $false))

  Step ('starting Tor (' + $paths.Exe + ')...')
  $proc = Start-Process -FilePath $paths.Exe -ArgumentList @('-f', $paths.Rc) -WindowStyle Hidden -PassThru
  $deadline = (Get-Date).AddSeconds(35)
  while ((Get-Date) -lt $deadline) {
    if ($proc.HasExited) { return $null }
    if ((Test-LocalTcpPort $torHttpPort) -and (Test-LocalTcpPort $torControlPort)) {
      $raw = Get-Content -LiteralPath $paths.Log -Raw -ErrorAction SilentlyContinue
      if ($raw -and $raw -match 'Bootstrapped 100%') { return 'started' }
    }
    Start-Sleep -Milliseconds 800
  }
  return $null
}

function Send-TorNewNym {
  $paths = Get-TorPaths
  $candidates = @(
    $paths.Cookie,
    (Join-Path $env:USERPROFILE '.local\share\opencode\tor\tordata\control_auth_cookie')
  )
  $cookie = $null
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { $cookie = $c; break }
  }
  if (-not $cookie) { return $false }

  $bytes = [System.IO.File]::ReadAllBytes($cookie)
  $hex = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $torControlPort)
    $stream = $client.GetStream()
    $writer = New-Object System.IO.StreamWriter($stream, [System.Text.Encoding]::ASCII)
    $writer.NewLine = "`r`n"
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII)
    $writer.WriteLine('AUTHENTICATE ' + $hex)
    $writer.Flush()
    if (($reader.ReadLine()) -notmatch '^250') { return $false }
    $writer.WriteLine('SIGNAL NEWNYM')
    $writer.Flush()
    if (($reader.ReadLine()) -notmatch '^250') { return $false }
    $writer.WriteLine('QUIT')
    $writer.Flush()
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Try-TorFallback {
  $state = Start-TorIfNeeded
  if (-not $state) { return $false }
  Step ('Tor ' + $state + '; requesting fresh circuit (SIGNAL NEWNYM)...')
  $null = Send-TorNewNym
  Start-Sleep -Seconds 2

  $torProxy = 'http://127.0.0.1:' + $torHttpPort
  $trace = $null
  for ($i = 0; $i -lt 5 -and -not $trace; $i++) {
    $trace = Get-Trace @{ UseBasicParsing = $true; Uri = 'https://www.cloudflare.com/cdn-cgi/trace'; TimeoutSec = 10 } $torProxy
    if (-not $trace) { Start-Sleep -Seconds 2 }
  }
  if (-not $trace) {
    Add-ResetLog 'tor circuit did not pass trace'
    return $false
  }

  $script:proxy = $torProxy
  $script:proxied = $true
  $script:tlsBypass = $false

  if (-not $probeCli) {
    $script:failure = $null
    $script:success = $true
    Ok ('Tor exit active: ' + $trace)
    return $true
  }

  Step 'confirming free usage works over Tor...'
  $result = ConfirmUsage
  if ($result -eq $true) {
    $script:failure = $null
    $script:success = $true
    $script:verified = $true
    Ok ('free usage works via Tor (' + $trace + ').')
    return $true
  }

  $script:proxy = ''
  $script:proxied = $false
  $script:failure = if ($result -eq $null) { 'Tor exit could not verify free usage.' } else { 'Tor exit was still limited.' }
  return $false
}

function SyncServiceProxy([string]$activeProxy, [bool]$TlsBypass = $false) {
  $configRoots = @((Join-Path $env:USERPROFILE '.config\opencode'))
  if ($env:XDG_CONFIG_HOME) {
    $configRoots += (Join-Path $env:XDG_CONFIG_HOME 'opencode')
  }

  $proxyKeys = @('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'NODE_TLS_REJECT_UNAUTHORIZED', 'ALLOW_INSECURE_TLS')
  try { Add-Type -AssemblyName System.Web.Extensions -ErrorAction Stop } catch { return }
  $serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer

  foreach ($dir in ($configRoots | Select-Object -Unique)) {
    $serviceFile = Join-Path $dir 'service.json'
    if (-not (Test-Path -LiteralPath $serviceFile -PathType Leaf)) { continue }
    try {
      $raw = Get-Content -LiteralPath $serviceFile -Raw -Encoding UTF8
      $cfg = $serializer.DeserializeObject($raw)
      if (-not ($cfg -is [System.Collections.IDictionary]) -or -not $cfg.ContainsKey('env')) { continue }
      $envMap = $cfg['env']
      if (-not ($envMap -is [System.Collections.IDictionary])) { continue }
      $changed = $false
      foreach ($k in $proxyKeys) {
        if ($envMap.ContainsKey($k)) {
          $null = $envMap.Remove($k)
          $changed = $true
        }
      }
      if ($activeProxy) {
        $envMap['HTTP_PROXY'] = $activeProxy
        $envMap['HTTPS_PROXY'] = $activeProxy
        $envMap['http_proxy'] = $activeProxy
        $envMap['https_proxy'] = $activeProxy
        $envMap['NO_PROXY'] = '127.0.0.1,localhost,::1'
        $envMap['no_proxy'] = '127.0.0.1,localhost,::1'
        if ($TlsBypass) {
          $envMap['NODE_TLS_REJECT_UNAUTHORIZED'] = '0'
          $envMap['ALLOW_INSECURE_TLS'] = '1'
        }
        $changed = $true
      } elseif ($envMap.Count -eq 0) {
        $null = $cfg.Remove('env')
        $changed = $true
      }
      if ($changed) {
        $json = $serializer.Serialize($cfg)
        [System.IO.File]::WriteAllText($serviceFile, $json, (New-Object System.Text.UTF8Encoding $false))
        Ok ('updated proxy routing in ' + $serviceFile)
      }
    } catch {}
  }
}

# PowerShell port of C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\plugin\index.js
# (panel: C:\Users\Admin\Downloads\opencode-bypass-fixed-1\opencode-bypass-fixed\panel).
# The Node plugin is the reference only; the CONNECT + TLS probe below runs in-process via Add-Type.
function Initialize-BypassVerifier {
  if ('PrimeBypass.ProxyVerifier' -as [type]) { return $true }

  $source = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace PrimeBypass {
  public static class ProxyVerifier {
    private static async Task<bool> ProbeAsync(string proxyHost, int proxyPort, string targetHost, int targetPort, int timeoutMs) {
      TcpClient client = new TcpClient();
      try {
        Task connect = client.ConnectAsync(proxyHost, proxyPort);
        if (await Task.WhenAny(connect, Task.Delay(timeoutMs)).ConfigureAwait(false) != connect) return false;
        await connect.ConfigureAwait(false);
        client.NoDelay = true;
        NetworkStream net = client.GetStream();

        string request = "CONNECT " + targetHost + ":" + targetPort + " HTTP/1.1\r\nHost: " + targetHost + ":" + targetPort + "\r\nProxy-Connection: Keep-Alive\r\n\r\n";
        byte[] reqBytes = Encoding.ASCII.GetBytes(request);
        Task write = net.WriteAsync(reqBytes, 0, reqBytes.Length);
        if (await Task.WhenAny(write, Task.Delay(timeoutMs)).ConfigureAwait(false) != write) return false;
        await write.ConfigureAwait(false);

        byte[] buffer = new byte[4096];
        StringBuilder header = new StringBuilder();
        int headerEnd = -1;
        while (headerEnd < 0 && header.Length < 16384) {
          Task<int> read = net.ReadAsync(buffer, 0, buffer.Length);
          if (await Task.WhenAny(read, Task.Delay(timeoutMs)).ConfigureAwait(false) != read) return false;
          int count = await read.ConfigureAwait(false);
          if (count <= 0) return false;
          header.Append(Encoding.ASCII.GetString(buffer, 0, count));
          headerEnd = header.ToString().IndexOf("\r\n\r\n", StringComparison.Ordinal);
        }
        if (headerEnd < 0) return false;

        string text = header.ToString();
        int lineEnd = text.IndexOf("\r\n", StringComparison.Ordinal);
        string firstLine = lineEnd >= 0 ? text.Substring(0, lineEnd) : text;
        string[] parts = firstLine.Split(' ');
        int status;
        if (parts.Length < 2 || !Int32.TryParse(parts[1], out status) || status < 200 || status >= 300) return false;

        using (SslStream ssl = new SslStream(net, false, new RemoteCertificateValidationCallback(delegate(object sender, X509Certificate cert, X509Chain chain, SslPolicyErrors errors) { return true; }))) {
          Task auth = ssl.AuthenticateAsClientAsync(targetHost, null, SslProtocols.Tls12, false);
          if (await Task.WhenAny(auth, Task.Delay(timeoutMs)).ConfigureAwait(false) != auth) return false;
          await auth.ConfigureAwait(false);
          return true;
        }
      } catch {
        return false;
      } finally {
        try { client.Close(); } catch { }
      }
    }

    private static readonly string[] RequiredHosts = new string[] { "opencode.ai", "getprimecode.pages.dev" };

    private static async Task<bool> ProbeHostsAsync(string proxyHost, int proxyPort, int timeoutMs) {
      foreach (string host in RequiredHosts) {
        if (!await ProbeAsync(proxyHost, proxyPort, host, 443, timeoutMs).ConfigureAwait(false)) return false;
      }
      return true;
    }

    public static bool Check(string proxy, int timeoutMs) {
      try {
        Uri uri = new Uri(proxy);
        return ProbeHostsAsync(uri.Host, uri.Port, timeoutMs).GetAwaiter().GetResult();
      } catch {
        return false;
      }
    }

    private static async Task<string[]> VerifyAsync(string[] candidates, int rounds, int concurrency, int timeoutMs, int maxSaved) {
      List<KeyValuePair<string, double>> working = new List<KeyValuePair<string, double>>();
      object gate = new object();
      int cursor = 0;
      int workerCount = Math.Min(Math.Max(1, concurrency), Math.Max(1, candidates.Length));
      List<Task> tasks = new List<Task>();

      for (int w = 0; w < workerCount; w++) {
        tasks.Add(Task.Run(async delegate {
          while (true) {
            int index = Interlocked.Increment(ref cursor) - 1;
            if (index >= candidates.Length) break;

            string proxy = candidates[index];
            Uri uri;
            try { uri = new Uri(proxy); } catch { continue; }

            bool stable = true;
            double total = 0;
            for (int r = 0; r < rounds; r++) {
              Stopwatch watch = Stopwatch.StartNew();
              bool ok = await ProbeHostsAsync(uri.Host, uri.Port, timeoutMs).ConfigureAwait(false);
              watch.Stop();
              if (!ok) { stable = false; break; }
              total += watch.Elapsed.TotalMilliseconds;
            }

            if (stable) {
              lock (gate) {
                working.Add(new KeyValuePair<string, double>(proxy, total / rounds));
              }
            }
          }
        }));
      }

      await Task.WhenAll(tasks).ConfigureAwait(false);
      working.Sort(delegate(KeyValuePair<string, double> a, KeyValuePair<string, double> b) {
        return a.Value.CompareTo(b.Value);
      });

      int count = Math.Min(maxSaved, working.Count);
      string[] result = new string[count];
      for (int i = 0; i < count; i++) result[i] = working[i].Key;
      return result;
    }

    public static string[] Verify(string[] candidates, int rounds, int concurrency, int timeoutMs, int maxSaved) {
      return VerifyAsync(candidates, rounds, concurrency, timeoutMs, maxSaved).GetAwaiter().GetResult();
    }
  }
}
'@

  try {
    Add-Type -TypeDefinition $source -Language CSharp -ErrorAction Stop
    if (-not ('PrimeBypass.ProxyVerifier' -as [type])) { throw 'verifier type did not load.' }
    return $true
  } catch {
    $script:failure = 'bypass verifier could not start: ' + $_.Exception.Message
    return $false
  }
}

function ConvertTo-BypassProxy([string]$Line) {
  if (-not $Line) { return $null }
  $value = $Line.Trim()
  if (-not $value -or $value.StartsWith('#')) { return $null }

  $proxyHost = ''
  $port = 0

  if ($value -match '://') {
    try { $uri = [Uri]$value } catch { return $null }
    if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') { return $null }
    $proxyHost = $uri.Host
    $port = $uri.Port
    if ($port -le 0) {
      if ($uri.Scheme -eq 'https') { $port = 443 } else { $port = 80 }
    }
  } elseif ($value -match '^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+):(\d{1,5})$') {
    $proxyHost = $Matches[1].Trim('[', ']')
    $port = [int]$Matches[2]
  } else {
    return $null
  }

  if (-not $proxyHost -or $port -lt 1 -or $port -gt 65535) { return $null }

  if ($proxyHost -match '^\d{1,3}(\.\d{1,3}){3}$') {
    foreach ($part in $proxyHost.Split('.')) {
      if ($part -notmatch '^\d{1,3}$' -or [int]$part -gt 255) { return $null }
    }
  }

  return ('http://' + $proxyHost + ':' + $port)
}

function Get-BypassProxyCandidates([bool]$Force) {
  $proxyFile = Join-Path $bypassDataDir 'proxies.txt'
  $result = New-Object 'System.Collections.Generic.List[string]'
  $seen = New-Object 'System.Collections.Generic.HashSet[string]'

  if (-not $Force -and (Test-Path -LiteralPath $proxyFile -PathType Leaf)) {
    try {
      foreach ($line in (Get-Content -LiteralPath $proxyFile -ErrorAction Stop)) {
        $proxy = ConvertTo-BypassProxy $line
        if ($proxy -and $seen.Add($proxy)) { $result.Add($proxy) }
      }
    } catch {}
  }

  if ($result.Count -gt 0) { return $result.ToArray() }

  $oldProgress = $ProgressPreference
  $ProgressPreference = 'SilentlyContinue'
  try {
    foreach ($url in $bypassProxySources) {
      if ($result.Count -ge 400) { break }
      try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 14 -ErrorAction Stop
        $content = $response.Content
        if ($content -is [byte[]]) { $content = [Text.Encoding]::UTF8.GetString($content) }
      } catch {
        continue
      }

      foreach ($line in ($content -split '\r?\n')) {
        if ($result.Count -ge 400) { break }
        $proxy = ConvertTo-BypassProxy $line
        if ($proxy -and $seen.Add($proxy)) { $result.Add($proxy) }
      }
    }
  } finally {
    $ProgressPreference = $oldProgress
  }

  return $result.ToArray()
}

function Save-BypassProxies([string[]]$Proxies) {
  try {
    if (-not (Test-Path -LiteralPath $bypassDataDir)) {
      New-Item -ItemType Directory -Force -Path $bypassDataDir | Out-Null
    }
    $file = Join-Path $bypassDataDir 'proxies.txt'
    $temp = $file + '.tmp'
    [IO.File]::WriteAllLines($temp, [string[]]$Proxies, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $file -Force
  } catch {}
}

function Get-VerifiedBypassProxies([bool]$ForceRefresh = $false) {
  if (-not (Initialize-BypassVerifier)) { return @() }

  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

  $startRound = 0
  if ($ForceRefresh) { $startRound = 1 }
  for ($round = $startRound; $round -lt 2; $round++) {
    $candidates = @(Get-BypassProxyCandidates ($round -gt 0))
    if ($candidates.Count -eq 0) { continue }

    Step ("testing " + $candidates.Count + " free proxies from the reference list (round " + ($round + 1) + ")...")
    $verified = [PrimeBypass.ProxyVerifier]::Verify([string[]]$candidates, 2, 22, 4000, 60)
    if ($verified -and $verified.Length -gt 0) {
      Save-BypassProxies $verified
      return $verified
    }
  }

  return @()
}

function Read-BypassStartIndex([int]$Count) {
  $stateFile = Join-Path $bypassDataDir '.bypass-state.json'
  if (Test-Path -LiteralPath $stateFile -PathType Leaf) {
    try {
      $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
      $index = [int]$state.index
      if ($index -ge 0) { return ($index % $Count) }
    } catch {}
  }
  return 0
}

function Write-BypassNextIndex([int]$Index) {
  try {
    if (-not (Test-Path -LiteralPath $bypassDataDir)) {
      New-Item -ItemType Directory -Force -Path $bypassDataDir | Out-Null
    }
    $stateFile = Join-Path $bypassDataDir '.bypass-state.json'
    $state = @{ index = $Index; updatedAt = (Get-Date).ToUniversalTime().ToString('o') }
    $temp = $stateFile + '.tmp'
    [IO.File]::WriteAllText($temp, (($state | ConvertTo-Json -Depth 4) + [Environment]::NewLine), (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $stateFile -Force
  } catch {}
}

function Try-BypassFallback {
  if ($warpCli) {
    try { $null = ProxyClient @('disconnect') } catch {}
    $script:useLocalProxy = $false
  }

  Remove-Item Env:HTTP_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:HTTPS_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:PRIMECODE_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:NODE_TLS_REJECT_UNAUTHORIZED -ErrorAction SilentlyContinue
  Remove-Item Env:ALLOW_INSECURE_TLS -ErrorAction SilentlyContinue
  $script:proxy = ''
  $script:proxied = $false
  $script:tlsBypass = $false

  Step 'WARP did not land a working route; trying the opencode-bypass proxy method in PowerShell...'
  Add-ResetLog ('bypass reference root: ' + $bypassRoot + ' (present=' + (Test-Path -LiteralPath $bypassRoot -PathType Container) + ')')
  Add-ResetLog ('bypass reference plugin: ' + $bypassPluginJs + ' (present=' + (Test-Path -LiteralPath $bypassPluginJs -PathType Leaf) + ')')
  Add-ResetLog ('bypass reference panel: ' + $bypassPanelDir + ' (present=' + (Test-Path -LiteralPath $bypassPanelDir -PathType Container) + ')')

  try {
    $verified = @(Get-VerifiedBypassProxies)
  } catch {
    $script:failure = 'bypass fallback failed: ' + $_.Exception.Message
    return $false
  }

  $count = $verified.Count
  if ($count -eq 0) {
    $script:failure = 'bypass fallback found no stable free proxies.'
    return $false
  }

  $startIndex = Read-BypassStartIndex $count
  $refreshed = $false

  for ($batch = 0; $batch -lt 2; $batch++) {
    $probed = 0

    # Like the reference selectLiveProxy(): skip entries that fail a live CONNECT probe.
    for ($offset = 0; $offset -lt $count -and $probed -lt $maxBypassAttempts; $offset++) {
      $index = ($startIndex + $offset) % $count
      $selected = [string]$verified[$index]

      $live = $false
      for ($check = 1; $check -le 2 -and -not $live; $check++) {
        $live = [PrimeBypass.ProxyVerifier]::Check($selected, 3500)
        if (-not $live -and $check -lt 2) { Start-Sleep -Milliseconds 300 }
      }
      if (-not $live) {
        Add-ResetLog ('bypass proxy dead on live check, skipping: ' + $selected)
        continue
      }

      $probed++
      Write-BypassNextIndex (($index + 1) % $count)

      $script:proxy = $selected
      $script:proxied = $true
      $script:tlsBypass = $true
      Write-Host ''

      Step ("trying free proxy " + $probed + " of " + [Math]::Min($maxBypassAttempts, $count) + " (" + $selected + ")...")

      if (-not $probeCli) {
        $script:failure = $null
        $script:success = $true
        Ok ('bypass proxy selected: ' + $selected)
        return $true
      }

      Step 'confirming the limit is gone with the bypass proxy...'
      $result = ConfirmUsage

      if ($result -eq $null) {
        # SSL handshake resets, refused CONNECT tunnels and timeouts come back as null. Retry this
        # proxy once on a fresh connection, then move on to the next proxy instead of switching
        # Prime Code to a route that could not answer the usage probe.
        Add-ResetLog ('bypass proxy probe failed, retrying once: ' + $selected)
        Step 'proxy connection failed (SSL or reset), retrying this proxy once...'
        Start-Sleep -Milliseconds 500
        if ([PrimeBypass.ProxyVerifier]::Check($selected, 3500)) {
          $result = ConfirmUsage
        }
      }

      if ($result -eq $true) {
        $script:failure = $null
        $script:success = $true
        $script:verified = $true
        Ok ('free usage works again via bypass proxy ' + $selected + '.')
        return $true
      }

      if ($result -eq $null) {
        Add-ResetLog ('bypass proxy failed SSL/usage probe, skipping: ' + $selected)
        $script:failure = 'no bypass proxy could complete the SSL usage probe.'
        $script:proxy = ''
        $script:proxied = $false
        $script:tlsBypass = $false
        continue
      }

      $script:failure = 'the bypass proxy was still limited.'
    }

    if ($probed -gt 0 -or $refreshed) { break }

    # The cached list was entirely dead. Pull fresh proxies from the GitHub lists and try once more.
    $refreshed = $true
    Step 'cached free proxies are dead; fetching a fresh proxy list from GitHub...'
    try {
      $verified = @(Get-VerifiedBypassProxies $true)
    } catch {
      $script:failure = 'bypass fallback failed: ' + $_.Exception.Message
      break
    }
    $count = $verified.Count
    if ($count -eq 0) {
      $script:failure = 'bypass fallback found no stable free proxies.'
      break
    }
    $startIndex = Read-BypassStartIndex $count
  }

  if (-not $script:failure) {
    $script:failure = 'bypass fallback found no live free proxies.'
  }

  $script:proxy = ''
  $script:proxied = $false
  $script:tlsBypass = $false
  return $false
}
$failure = $null
$success = $false
$verified = $false

try {
  # Rotate the route in place: Prime Code stays open, so there is no startup account check to fail
  # while the tunnel is being replaced.
  Step 'starting the fresh route while Prime Code stays open...'

  $before = $null
  try { $before = ProxyTrace 5 } catch {}
  if (-not $before) {
    try { $before = TraceIp } catch {}
  }

  $warpCli = FindProxyClient

  if ($warpCli) {
    $warpFailures = 0

    for ($attempt = 1; $attempt -le $maxRouteAttempts; $attempt++) {
      Step ("rotating the local proxy route (attempt $attempt of $maxRouteAttempts)...")

      try {
        $after = RotateProxy $before
      } catch {
        $failure = $_.Exception.Message
        $after = $null
      }

      if (-not $after) {
        $failure = 'the local proxy did not come up in time.'
        $warpFailures++
        if ($warpFailures -ge $warpFallbackAfter) {
          if ((Try-TorFallback) -or (Try-BypassFallback)) { $success = $true }
          break
        }
        continue
      }

      # A new exit is the point of the reset, so an unchanged address means the rotation did not
      # land and the next attempt starts from this one instead of reusing a dead address.
      if ($before -and $after -eq $before) {
        $failure = 'the route did not change.'
        $before = $after
        $warpFailures++
        if ($warpFailures -ge $warpFallbackAfter) {
          if ((Try-TorFallback) -or (Try-BypassFallback)) { $success = $true }
          break
        }
        continue
      }

      $failure = $null
      if ($script:useLocalProxy) {
        $proxy = 'http://127.0.0.1:' + $warpPort
        $proxied = $true
      } else {
        $proxy = ''
        $proxied = $false
        Remove-Item Env:HTTPS_PROXY -ErrorAction SilentlyContinue
        Remove-Item Env:HTTP_PROXY -ErrorAction SilentlyContinue
        Remove-Item Env:PRIMECODE_PROXY -ErrorAction SilentlyContinue
      }
      $before = $after

      Write-Host ''

      # No probe means no way to tell a real reset from a merely different, still-limited route.
      if (-not $probeCli) {
        $success = $true
        break
      }

      Step 'confirming the limit is gone...'
      $result = ConfirmUsage

      if ($result -eq $true) {
        $success = $true
        $verified = $true
        Ok 'free usage works again.'
        break
      }

      $failure = if ($result -eq $null) { 'the usage probe could not verify the new route.' } else { 'the limit was still counted after the proxy route changed.' }
      $proxied = $false
      $proxy = $null
      $warpFailures++
      if ($warpFailures -ge $warpFallbackAfter) {
        if (Try-BypassFallback) { $success = $true }
        break
      }
    }
  } else {
    $failure = 'the local proxy is not installed on this machine.'
    if ((Try-TorFallback) -or (Try-BypassFallback)) { $success = $true }
  }
} catch {
  $failure = $_.Exception.Message
}

# A reset that could not find a usable address must not read as a success: the app stays open, and
# the marker holds off the next automatic reset so it cannot spin in a loop.
if ($probeCli) {
  $markerDirectory = Join-Path $stateRoot 'opencode'
  New-Item -ItemType Directory -Force -Path $markerDirectory | Out-Null

  if ($success) {
    Remove-Item -LiteralPath $resetMarker -Force -ErrorAction SilentlyContinue
  } else {
    $milliseconds = [int64]((Get-Date).ToUniversalTime() - [datetime]'1970-01-01T00:00:00Z').TotalMilliseconds
    Set-Content -LiteralPath $resetMarker -Value ([string]$milliseconds) -NoNewline -Force
    Write-Host ''

    if ($failure) { Bad $failure }

    Write-Host ' The limit could not be reset. Prime Code stays open; the next automatic reset waits' -ForegroundColor DarkGray
    Write-Host ' before trying again.' -ForegroundColor DarkGray
  }
}

if ($success -and $failure) { Bad $failure }

if ($success) {
  Ok 'done. back to vibecoding.'
}

Write-Host ''

if ($proxied -and $proxy) {
  Step 'pointing Prime Code at the fresh route...'

  $env:HTTPS_PROXY = $proxy
  $env:HTTP_PROXY = $proxy
  $env:PRIMECODE_PROXY = $proxy

  $env:NO_PROXY = (
    @($env:NO_PROXY, '127.0.0.1', 'localhost', '::1') |
      Where-Object { $_ } |
      ForEach-Object { $_.Trim() } |
      Where-Object { $_ } |
      Select-Object -Unique
  ) -join ','

  if ($tlsBypass) {
    $env:NODE_TLS_REJECT_UNAUTHORIZED = '0'
    $env:ALLOW_INSECURE_TLS = '1'
  } else {
    Remove-Item Env:NODE_TLS_REJECT_UNAUTHORIZED -ErrorAction SilentlyContinue
    Remove-Item Env:ALLOW_INSECURE_TLS -ErrorAction SilentlyContinue
  }

  SyncServiceProxy $proxy ([bool]$tlsBypass)
} else {
  Remove-Item Env:HTTPS_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:HTTP_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:PRIMECODE_PROXY -ErrorAction SilentlyContinue
  Remove-Item Env:NODE_TLS_REJECT_UNAUTHORIZED -ErrorAction SilentlyContinue
  Remove-Item Env:ALLOW_INSECURE_TLS -ErrorAction SilentlyContinue
  SyncServiceProxy '' $false
}

if ($proxied -and -not $automatic) {
  Write-Host ' (the local proxy stays connected; the next reset picks a fresh route.)' -ForegroundColor DarkGray
}

Write-Host ''
$uiFailed = [bool]($failure -or ($probeCli -and -not $success))
Write-Host ('  +' + ('-' * 60) + '+') -ForegroundColor DarkGray
if ($uiFailed) {
  Write-UiBox '  RESET INCOMPLETE' 'Red'
  Write-UiBox '  Check the notes above, then run it again.' 'Gray'
} elseif ($failure) {
  Write-UiBox '  RESET COMPLETE  /  see notes above' 'Yellow'
} else {
  Write-UiBox '  RESET COMPLETE' 'Green'
  Write-UiBox '  Fresh route locked in. Prime Code stays open.' 'Gray'
}
Write-Host ('  +' + ('-' * 60) + '+') -ForegroundColor DarkGray

if ($statusFile) {
  try {
    $statusMilliseconds = [int64]((Get-Date).ToUniversalTime() - [datetime]'1970-01-01T00:00:00Z').TotalMilliseconds
    $statusPayload = @{
      success = [bool](-not $uiFailed)
      proxy = [string]$proxy
      tlsBypass = [bool]$tlsBypass
      updatedAt = $statusMilliseconds
    } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($statusFile, $statusPayload, (New-Object System.Text.UTF8Encoding($false)))
  } catch {}
}

# The run closes itself as soon as the work is done; manual runs pause briefly so the result box is readable.
try { Stop-Transcript | Out-Null } catch {}
if (-not $automatic) {
  Write-Host '  Closing in 5 seconds...' -ForegroundColor DarkGray
  Start-Sleep -Seconds 5
}

# The launcher script exposes local paths and lives in shared temp; remove it before exit so
# nothing is left behind for another local user to read.
try { Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue } catch {}
try { if ($script:hasResetMutex -and $script:resetMutex) { $script:resetMutex.ReleaseMutex() } } catch {}
try { if ($script:resetMutex) { $script:resetMutex.Dispose() } } catch {}

if ($failure -or ($probeCli -and -not $success)) { exit 1 }
exit 0
