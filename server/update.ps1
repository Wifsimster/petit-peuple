# Second half of the self-update (see update.ts). Runs from a temporary folder,
# waits for the game to stop, then runs the downloaded setup program: it installs
# over the game and starts it again. Written for Windows PowerShell 5.1, the one every Windows has.
#
# The game starts it with -Detach. Whatever the game starts is killed when the
# game's window closes (Windows ties them together), so with -Detach this script
# only starts itself again through WMI, which makes a process that belongs to
# nobody, and says whether that worked. The game closes only once it has.
param(
  [int] $Wait = 0,
  [Parameter(Mandatory = $true)] [string] $Package,
  [switch] $Detach
)
$ErrorActionPreference = 'Stop'
if ($Detach) {
  $line = '"{0}" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}" -Wait {2} -Package "{3}"' -f (Join-Path $PSHOME 'powershell.exe'), $PSCommandPath, $Wait, $Package
  $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16] 0 }
  $made = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $line; ProcessStartupInformation = $startup }
  if ($made.ReturnValue -ne 0) { exit 10 + $made.ReturnValue }
  exit 0
}
if ($Wait -gt 0) {
  try { Wait-Process -Id $Wait -Timeout 30 -ErrorAction SilentlyContinue } catch {}
  # The window closes a moment after its server.
  Start-Sleep -Seconds 1
}
# /P shows its progress without asking anything, /R starts the game again.
# Not Start-Process -Wait: it would also wait for the game the setup starts again.
$setup = Start-Process -FilePath $Package -ArgumentList '/P', '/R' -PassThru
$null = $setup.Handle
$setup.WaitForExit()
exit $setup.ExitCode
