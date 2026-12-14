; Hooks into Tauri's NSIS installer (bundle.windows.nsis.installerHooks).
;
; The game is two processes: the window, and the Node server it starts from
; resources\node.exe. Tauri's installer only knows about the window: while the
; game is open, or when its server outlives it, the files stay locked and
; replacing or removing the game fails ("Impossible de désinstaller le
; programme !"). So before anything is copied or removed, every process
; started from the install folder is stopped.

!include LogicLib.nsh
!include FileFunc.nsh

!define PP_POWERSHELL '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command'
; The folder comes through the environment: a path may hold a quote.
!define PP_CLOSE_PROCESSES "$$dirs = @($$env:PETIT_PEUPLE_DIR); $$entries = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object { $$_.DisplayName -eq 'Petit Peuple' }; foreach ($$entry in $$entries) { if ($$entry.InstallLocation) { $$dirs += $$entry.InstallLocation.Trim([char]34) } }; 1..3 | ForEach-Object { Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | ForEach-Object { $$exe = $$_.ExecutablePath; if ($$exe) { foreach ($$dir in $$dirs) { if ($$dir -and $$exe.StartsWith($$dir, [StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue; break } } } }; Start-Sleep -Milliseconds 500 }"

!macro PP_CLOSE_GAME
  Push $0
  System::Call 'kernel32::SetEnvironmentVariable(t "PETIT_PEUPLE_DIR", t "$INSTDIR\")i'
  nsExec::Exec `${PP_POWERSHELL} "${PP_CLOSE_PROCESSES}"`
  Pop $0
  Pop $0
!macroend

; Before the first page: the "already installed" page runs the uninstaller of the
; version in place, which may be an older one that does not stop the server itself.
!define MUI_CUSTOMFUNCTION_GUIINIT PetitPeupleBeforeFirstPage
Function PetitPeupleBeforeFirstPage
  Push $0
  ClearErrors
  ${GetOptions} $CMDLINE "/P" $0
  ${If} ${Errors}
    !insertmacro PP_CLOSE_GAME
  ${Else}
    ; Passive: the update started from inside the game, which has already closed.
    !insertmacro PP_CLOSE_GAME
  ${EndIf}
  Pop $0
FunctionEnd

; A silent installation shows no page at all.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro PP_CLOSE_GAME
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PP_CLOSE_GAME
!macroend
