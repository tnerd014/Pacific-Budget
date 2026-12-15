; NSIS pre-install hardening hook (ported from Payroll Pro)
; Prevents "Pacific Budget cannot be closed" & Windows 260-char MAX_PATH upgrade errors
!macro customCheckAppRunning
  nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}" /T'
  Pop $0
  Sleep 300

  ${If} $INSTDIR != ""
    nsExec::ExecToLog '"$SYSDIR\cmd.exe" /C if exist "\\?\$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor" rmdir /S /Q "\\?\$INSTDIR\resources\app.asar.unpacked\node_modules\@capacitor"'
    Pop $0
  ${EndIf}
!macroend
