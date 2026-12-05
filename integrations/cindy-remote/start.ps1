param(
  [string]$Magpie = '',
  [string]$ConfigRoot = (Join-Path $env:USERPROFILE '.config/cindy-remote-gateway'),
  [ValidateRange(1024,65535)][int]$Port = 3426,
  [string]$BunPath = '',
  [switch]$Web,
  [ValidateRange(1024,65535)][int]$WebPort = 3430,
  [switch]$NoOpen
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts/windows-launch.ps1')
$taskExe = Resolve-GatewayMagpie $Magpie
$taskVariables = @('XDG_CONFIG_HOME','MAGPIE_NO_ACCOUNTS','MAGPIE_ADDR','MAGPIE_BUN')
$taskPrevious = @{}
foreach ($taskName in $taskVariables) { $taskPrevious[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process') }
try {
  $env:XDG_CONFIG_HOME = [IO.Path]::GetFullPath($ConfigRoot)
  $env:MAGPIE_NO_ACCOUNTS = '1'
  $env:MAGPIE_ADDR = "127.0.0.1:$Port"
  $taskBun = Resolve-GatewayBun $BunPath
  if ($taskBun) { $env:MAGPIE_BUN = $taskBun }
  if ($Web) {
    $taskArgs = @('web','--gateway','--addr',"127.0.0.1:$WebPort")
    if ($NoOpen) { $taskArgs += '--no-open' }
    Invoke-GatewayMagpie $taskExe $taskArgs
  } else { Invoke-GatewayMagpie $taskExe @('serve') }
} finally {
  foreach ($taskName in $taskVariables) { [Environment]::SetEnvironmentVariable($taskName, $taskPrevious[$taskName], 'Process') }
}
