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
!define PP_PROCESSES 'Get-CimInstance Win32_Process | Where-Object { $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$env:PETIT_PEUPLE_DIR, [StringComparison]::OrdinalIgnoreCase) }'

; ASK = 1: the player is asked first, and may give up the installation.
!macro PP_CLOSE_GAME ASK
  Push $0
  System::Call 'kernel32::SetEnvironmentVariable(t "PETIT_PEUPLE_DIR", t "$INSTDIR\")i'
  nsExec::Exec `${PP_POWERSHELL} "exit @(${PP_PROCESSES}).Count"`
  Pop $0
  ${If} $0 > 0
    !if "${ASK}" == "1"
      MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Petit Peuple est ouvert : il va être fermé pour continuer." IDOK +2
      Quit
    !endif
    nsExec::Exec `${PP_POWERSHELL} "${PP_PROCESSES} | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 800"`
    Pop $0
  ${EndIf}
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
    !insertmacro PP_CLOSE_GAME 1
  ${Else}
    ; Passive: the update started from inside the game, which has already closed.
    !insertmacro PP_CLOSE_GAME 0
  ${EndIf}
  Pop $0
FunctionEnd

; A silent installation shows no page at all.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro PP_CLOSE_GAME 0
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PP_CLOSE_GAME 0
!macroend
