function Resolve-GatewayMagpie([string]$Value) {
  if (-not $Value) {
    $taskPortable = Join-Path (Split-Path -Parent $PSScriptRoot) 'magpie.exe'
    if (Test-Path -LiteralPath $taskPortable) { $Value = $taskPortable }
    else { $Value = 'magpie' }
  }
  $taskCommand = Get-Command $Value -CommandType Application -ErrorAction Stop | Select-Object -First 1
  return $taskCommand.Source
}

function ConvertTo-GatewayArgument([string]$Value) {
  if ($Value.Length -eq 0) { return '""' }
  if ($Value -notmatch '[\s"]') { return $Value }
  # Quote for the Windows native argv parser, including JSON and paths ending
  # in a backslash. This is independent of PowerShell 5/7's & argument modes.
  $taskQuoted = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
  $taskQuoted = [regex]::Replace($taskQuoted, '(\\+)$', '$1$1')
  return '"' + $taskQuoted + '"'
}

function Invoke-GatewayMagpie([string]$Executable, [string[]]$Arguments) {
  $taskInfo = New-Object System.Diagnostics.ProcessStartInfo
  $taskInfo.FileName = $Executable
  $taskInfo.Arguments = ($Arguments | ForEach-Object { ConvertTo-GatewayArgument $_ }) -join ' '
  $taskInfo.WorkingDirectory = Split-Path -Parent $PSScriptRoot
  $taskInfo.UseShellExecute = $false
  $taskInfo.CreateNoWindow = $true
  $taskInfo.RedirectStandardOutput = $true
  $taskInfo.RedirectStandardError = $true
  $taskProcess = [System.Diagnostics.Process]::Start($taskInfo)
  try {
    $taskOutput = $taskProcess.StandardOutput.ReadLineAsync()
    $taskError = $taskProcess.StandardError.ReadLineAsync()
    while ($null -ne $taskOutput -or $null -ne $taskError) {
      $taskWrote = $false
      if ($null -ne $taskOutput -and $taskOutput.IsCompleted) {
        $taskLine = $taskOutput.GetAwaiter().GetResult()
        if ($null -eq $taskLine) { $taskOutput = $null }
        else { [Console]::Out.WriteLine($taskLine); $taskOutput = $taskProcess.StandardOutput.ReadLineAsync() }
        $taskWrote = $true
      }
      if ($null -ne $taskError -and $taskError.IsCompleted) {
        $taskLine = $taskError.GetAwaiter().GetResult()
        if ($null -eq $taskLine) { $taskError = $null }
        else { [Console]::Error.WriteLine($taskLine); $taskError = $taskProcess.StandardError.ReadLineAsync() }
        $taskWrote = $true
      }
      if (-not $taskWrote) { Start-Sleep -Milliseconds 20 }
    }
    $taskProcess.WaitForExit()
    if ($taskProcess.ExitCode -ne 0) { throw "Magpie command failed (exit $($taskProcess.ExitCode)). Configuration stopped." }
  } finally {
    if (-not $taskProcess.HasExited) { $taskProcess.Kill(); $taskProcess.WaitForExit(10000) | Out-Null }
    $taskProcess.Dispose()
  }
}

function Resolve-GatewayBun([string]$Value) {
  if ($Value) { return [IO.Path]::GetFullPath($Value) }
  $taskBundled = Join-Path (Split-Path -Parent $PSScriptRoot) 'runtime/bun.exe'
  if (Test-Path -LiteralPath $taskBundled) { return [IO.Path]::GetFullPath($taskBundled) }
  return ''
}
