param(
  [string]$Magpie = 'magpie',
  [string]$ConfigRoot = (Join-Path $env:USERPROFILE '.config/cindy-remote-gateway'),
  [ValidateRange(1024,65535)][int]$Port = 3426,
  [string]$BunPath = ''
)
$ErrorActionPreference = 'Stop'
$taskVariables = @('XDG_CONFIG_HOME','MAGPIE_NO_ACCOUNTS','MAGPIE_ADDR','MAGPIE_BUN')
$taskPrevious = @{}
foreach ($taskName in $taskVariables) { $taskPrevious[$taskName] = [Environment]::GetEnvironmentVariable($taskName, 'Process') }
try {
  $env:XDG_CONFIG_HOME = [IO.Path]::GetFullPath($ConfigRoot)
  $env:MAGPIE_NO_ACCOUNTS = '1'
  $env:MAGPIE_ADDR = "127.0.0.1:$Port"
  if ($BunPath) { $env:MAGPIE_BUN = [IO.Path]::GetFullPath($BunPath) }
  & $Magpie serve
  if ($LASTEXITCODE -ne 0) { throw "Magpie exited with status $LASTEXITCODE" }
} finally {
  foreach ($taskName in $taskVariables) { [Environment]::SetEnvironmentVariable($taskName, $taskPrevious[$taskName], 'Process') }
}
