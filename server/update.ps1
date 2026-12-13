# Second half of the self-update (see update.ts). Runs from a temporary folder,
# waits for the game to stop, then runs the downloaded setup program: it installs
# over the game and starts it again. Written for Windows PowerShell 5.1, the one every Windows has.
param(
  [int] $Wait = 0,
  [Parameter(Mandatory = $true)] [string] $Package
)
$ErrorActionPreference = 'Stop'
if ($Wait -gt 0) {
  try { Wait-Process -Id $Wait -Timeout 30 -ErrorAction SilentlyContinue } catch {}
  # The window closes a moment after its server.
  Start-Sleep -Seconds 1
}
# /P shows its progress without asking anything, /R starts the game again.
$setup = Start-Process -FilePath $Package -ArgumentList '/P', '/R' -Wait -PassThru
exit $setup.ExitCode
