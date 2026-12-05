param(
  [string]$Magpie = '',
  [string]$ConfigRoot = (Join-Path $env:USERPROFILE '.config/cindy-remote-gateway'),
  [ValidateSet('Cindy','ApiOnly','')][string]$Mode = '',
  [string]$CindyProfile = '',
  [string]$Share = '',
  [ValidateSet('cn','global','')][string]$ShareRegion = '',
  [string]$BunPath = '',
  [switch]$InstallPi,
  [switch]$NoUI,
  [switch]$NonInteractive
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts/windows-launch.ps1')
if (-not $Mode) {
  if ($NonInteractive) { throw 'Specify -Mode Cindy or -Mode ApiOnly with -NonInteractive.' }
  Write-Host '1. Use this Windows account''s existing Cindy login and authorized shares'
  Write-Host '2. Configure API providers in Magpie (no Cindy login required)'
  Write-Host '0. Cancel'
  $taskChoice = Read-Host 'Choose 1, 2 or 0'
  if ($taskChoice -eq '0') { return }
  if ($taskChoice -eq '1') { $Mode = 'Cindy' }
  elseif ($taskChoice -eq '2') { $Mode = 'ApiOnly' }
  else { throw 'No changes made. Run setup again and select 1 or 2.' }
}
$taskExe = Resolve-GatewayMagpie $Magpie
$taskRoot = [IO.Path]::GetFullPath($ConfigRoot)
$taskOptions = @{}
if ($Mode -eq 'Cindy') {
  # Preserve existing options when running setup again. A failed read is not
  # an empty configuration and must not overwrite the user's selected scope.
  $taskPluginFile = Join-Path $taskRoot 'magpie/plugins.json'
  if (Test-Path -LiteralPath $taskPluginFile) {
    $taskSaved = Get-Content -LiteralPath $taskPluginFile -Raw | ConvertFrom-Json
    if ($null -eq $taskSaved -or $taskSaved.plugins -isnot [array]) { throw 'The existing plugin list is invalid. Original file was not changed.' }
    foreach ($taskEntry in $taskSaved.plugins) {
      if ($taskEntry.spec -isnot [string]) { throw 'The existing plugin list is invalid. Original file was not changed.' }
      if ($taskEntry.spec -eq $PSScriptRoot -and $taskEntry.options) {
        if ($taskEntry.options -isnot [pscustomobject]) { throw 'Existing plugin options must be an object. Original file was not changed.' }
        foreach ($taskProperty in $taskEntry.options.PSObject.Properties) { $taskOptions[$taskProperty.Name] = $taskProperty.Value }
      }
    }
  }
  $taskCindyProfile = $CindyProfile
  if (-not $taskCindyProfile -and $taskOptions.profile) { $taskCindyProfile = $taskOptions.profile }
  if (-not $taskCindyProfile) {
    $taskCandidates = @('CindyGlobal','Cindy') | ForEach-Object { Join-Path $env:APPDATA $_ } | Where-Object {
      (Test-Path -LiteralPath (Join-Path $_ 'Local State')) -and (Test-Path -LiteralPath (Join-Path $_ 'safe-storage/cindy_auth_session_v1.enc'))
    }
    if (@($taskCandidates).Count -ne 1) { throw 'Sign in to Cindy first, or specify its profile with -CindyProfile. No account was adopted.' }
    $taskCindyProfile = @($taskCandidates)[0]
  }
  $taskCindyProfile = [IO.Path]::GetFullPath($taskCindyProfile)
  if (-not (Test-Path -LiteralPath (Join-Path $taskCindyProfile 'safe-storage/cindy_auth_session_v1.enc'))) { throw 'No saved Cindy session in the selected profile. Sign in to Cindy and run setup again.' }
  $taskOptions.profile = $taskCindyProfile
  if ($PSBoundParameters.ContainsKey('Share')) { $taskOptions.share = $Share }
  if ($ShareRegion) { $taskOptions.shareRegion = $ShareRegion }
  if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/ws/package.json')) -or
      -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/zod/package.json'))) {
    & npm ci --prefix $PSScriptRoot --omit=dev --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the locked plugin dependencies.' }
  }
}
$taskNames = @('XDG_CONFIG_HOME','MAGPIE_NO_ACCOUNTS','MAGPIE_ADDR','MAGPIE_BUN')
$taskPrevious = @{}
foreach ($taskName in $taskNames) { $taskPrevious[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process') }
try {
  $env:XDG_CONFIG_HOME = $taskRoot
  $env:MAGPIE_NO_ACCOUNTS = '1'
  $env:MAGPIE_ADDR = '127.0.0.1:3426'
  $taskBun = Resolve-GatewayBun $BunPath
  if ($taskBun) { $env:MAGPIE_BUN = $taskBun }
  if ($Mode -eq 'Cindy') {
    Invoke-GatewayMagpie $taskExe @('plugin','add',$PSScriptRoot)
    Invoke-GatewayMagpie $taskExe @('plugin','options',$PSScriptRoot,($taskOptions | ConvertTo-Json -Compress))
    Invoke-GatewayMagpie $taskExe @('plugin','login','cindy-remote')
  }
  if ($InstallPi) {
    $taskPiPackage = Join-Path (Split-Path -Parent $PSScriptRoot) 'pi-magpie'
    if (-not (Test-Path -LiteralPath (Join-Path $taskPiPackage 'package.json'))) { throw 'The pi-magpie package must be beside cindy-remote. Magpie setup is already saved.' }
    & pi install $taskPiPackage
    if ($LASTEXITCODE -ne 0) { throw 'Pi package installation failed; Magpie configuration is already saved.' }
  }
  Write-Host "Private configuration: $(Join-Path $taskRoot 'magpie')"
  Write-Host 'Add API providers and keys in the Magpie Providers page. Nothing is copied from the publisher''s account.'
  Write-Host 'In Pi: /login -> Magpie, then /model. Startup later: Start-Magpie.cmd.'
  if (-not $NoUI) { Invoke-GatewayMagpie $taskExe @('web','--gateway') }
} finally {
  foreach ($taskName in $taskNames) { [Environment]::SetEnvironmentVariable($taskName, $taskPrevious[$taskName], 'Process') }
}
