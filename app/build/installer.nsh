; Lexa Win — hooks NSIS (assisted installer).
; - Al desinstalar: siempre quita autoarranque.
; - Pregunta si borrar %APPDATA%\LexaWin (datos y claves); por defecto NO.

; Al actualizar se conservan los accesos directos: se les pone el identificador actual de la app.
!macro customInstall
  ${If} ${FileExists} "$newStartMenuLink"
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${EndIf}
  ${If} ${FileExists} "$newDesktopLink"
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}
  ClearErrors
!macroend

!macro customUnInstall
  ; Autoarranque (Electron setLoginItemSettings → Run)
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "LexaWin"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lexa Win"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "site.vurix.lexa"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "lexa-agent-win"

  ${IfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 \
      "¿Borrar mis datos y claves?$\r$\n$\r$\nEsto elimina %APPDATA%\LexaWin (preferencias, historial, gasto y claves cifradas).$\r$\nPor defecto no se borran." \
      IDYES lexa_delete_data IDNO lexa_keep_data
    lexa_delete_data:
      RMDir /r "$APPDATA\LexaWin"
    lexa_keep_data:
  ${Else}
    ; Silencioso: solo borra si pasaron --delete-app-data (misma convención electron-builder)
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "--delete-app-data" $R1
    ${IfNot} ${Errors}
      RMDir /r "$APPDATA\LexaWin"
    ${EndIf}
  ${EndIf}
!macroend
