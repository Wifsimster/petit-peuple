; Hooks into Tauri's NSIS installer (bundle.windows.nsis.installerHooks).
;
; The game is two processes: the window, and the Node server it starts from
; resources\node.exe. Tauri's installer only knows about the window: while the
; game is open, or when its server outlives it, the files stay locked and
; replacing or removing the game fails ("Impossible de désinstaller le
; programme !"). So before anything is copied or removed, every process
; started from the install folder is stopped, except the one doing the
; stopping: the uninstaller lives in that folder too, and when the setup runs it
; in place (uninstall.exe _?=<folder>) it would otherwise kill itself and the
; setup would report that the old version could not be removed.

!include LogicLib.nsh
!include FileFunc.nsh

!define PP_POWERSHELL '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command'
; The folder comes through the environment: a path may hold a quote.
!define PP_CLOSE_PROCESSES "$$dirs = @($$env:PETIT_PEUPLE_DIR); $$entries = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $$_.DisplayName -eq 'Petit Peuple' }; foreach ($$entry in $$entries) { if ($$entry.InstallLocation) { $$dirs += $$entry.InstallLocation.Trim([char]34) } }; 1..3 | ForEach-Object { Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | ForEach-Object { $$exe = $$_.ExecutablePath; if ($$exe -and $$_.ProcessId -ne [int]$$env:PETIT_PEUPLE_SELF) { foreach ($$dir in $$dirs) { if ($$dir -and $$exe.StartsWith($$dir, [StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue; break } } } }; Start-Sleep -Milliseconds 500 }"

!macro PP_CLOSE_GAME
  Push $0
  System::Call 'kernel32::SetEnvironmentVariable(t "PETIT_PEUPLE_DIR", t "$INSTDIR\")i'
  System::Call 'kernel32::GetCurrentProcessId()i.r0'
  System::Call 'kernel32::SetEnvironmentVariable(t "PETIT_PEUPLE_SELF", t "$0")i'
  nsExec::Exec `${PP_POWERSHELL} "${PP_CLOSE_PROCESSES}"`
  Pop $0
  Pop $0
!macroend

; Before the first page: the "already installed" page may run the uninstaller of
; the version in place. Versions since 1.15.2 ship one that kills itself (see
; above), so it is first replaced by this setup's own uninstaller; the game is
; closed as well, in case an older uninstaller does not stop the server.
!define MUI_CUSTOMFUNCTION_GUIINIT PetitPeupleBeforeFirstPage
Function PetitPeupleBeforeFirstPage
  !insertmacro PP_CLOSE_GAME
  ${If} ${FileExists} "$INSTDIR\uninstall.exe"
    ClearErrors
    WriteUninstaller "$INSTDIR\uninstall.exe"
    ClearErrors
  ${EndIf}
FunctionEnd

; A silent installation shows no page at all.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro PP_CLOSE_GAME
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PP_CLOSE_GAME
!macroend
