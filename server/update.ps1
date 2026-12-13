# Second half of the self-update (see update.ts). Runs from a temporary folder,
# waits for the game to stop, replaces it with the downloaded package, then
# starts it again. Written for Windows PowerShell 5.1, the one every Windows has.
param(
  [int] $Wait = 0,
  [Parameter(Mandatory = $true)] [ValidateSet('msi', 'zip', 'exe', 'setup')] [string] $Kind,
  [Parameter(Mandatory = $true)] [string] $Package,
  [Parameter(Mandatory = $true)] [string] $Target,
  [string] $Arch = 'x64',
  [switch] $NoStart,
  # Asked for from inside the game: its page is still open and reloads itself, no second one is opened.
  [switch] $Quiet
)
$ErrorActionPreference = 'Stop'
$code = 0
if ($Wait -gt 0) {
  try { Wait-Process -Id $Wait -Timeout 30 -ErrorAction SilentlyContinue } catch {}
  # The launcher script that started the game needs a moment to finish too.
  Start-Sleep -Seconds 1
}
try {
  if ($Kind -eq 'msi') {
    # /passive shows a progress bar and lets Windows ask for administrator rights.
    $setup = Start-Process msiexec -ArgumentList '/i', "`"$Package`"", '/passive', '/norestart' -Wait -PassThru
    $code = $setup.ExitCode
  } elseif ($Kind -eq 'setup') {
    # The native application's own installer: /P shows its progress without asking anything, /R starts the game again.
    $setup = Start-Process -FilePath $Package -ArgumentList '/P', '/R' -Wait -PassThru
    $code = $setup.ExitCode
  } elseif ($Kind -eq 'exe') {
    # A running program cannot be overwritten, but it is gone by now: keep it aside until the new one is in place.
    $old = "$Target.old"
    if (Test-Path $old) { Remove-Item -Force $old }
    Move-Item -Force $Target $old
    try { Copy-Item -Force $Package $Target } catch { Move-Item -Force $old $Target; throw }
    Unblock-File $Target
    Remove-Item -Force $old
  } else {
    $unpacked = Join-Path (Split-Path -Parent $Package) 'unpacked'
    Expand-Archive -LiteralPath $Package -DestinationPath $unpacked -Force
    $new = Join-Path $unpacked "PetitPeuple-win-$Arch"
    foreach ($needed in 'node.exe', 'Petit Peuple.cmd', 'dist\index.html', 'server\standalone.ts') {
      if (-not (Test-Path (Join-Path $new $needed))) { throw "The downloaded package has no $needed" }
    }
    # Built files carry a hash in their name: the old ones would pile up if left in place.
    foreach ($folder in 'dist', 'server', 'src') {
      $old = Join-Path $Target $folder
      if (Test-Path $old) { Remove-Item -Recurse -Force $old }
    }
    Copy-Item -Recurse -Force (Join-Path $new '*') $Target
    Get-ChildItem -Recurse $Target | Unblock-File
  }
} catch {
  $code = 1
}
if (-not $NoStart -and $Kind -ne 'setup') {
  # Whatever happened, the player asked to play: start what is installed.
  if ($Quiet) { $env:NO_OPEN = '1' }
  if ($Kind -eq 'exe') {
    if (Test-Path $Target) { Start-Process -FilePath $Target -WorkingDirectory (Split-Path -Parent $Target) -WindowStyle Minimized }
  } else {
    $launcher = Join-Path $Target 'Petit Peuple.cmd'
    if (Test-Path $launcher) { Start-Process -FilePath $launcher -WorkingDirectory $Target -WindowStyle Minimized }
  }
}
exit $code
