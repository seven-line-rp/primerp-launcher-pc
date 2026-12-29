# Let the standard electron-builder installer handle /S, updater and uninstall.
# Start the UI before the install mutex. The UI starts this same package with /S.
!macro preInit
  !ifndef BUILD_UNINSTALLER
    # 1.2.0 passes --updated --force-run but omits /S. Suppress both
    # the WPF wizard and the assisted NSIS pages before multiUser init.
    ${If} ${isUpdated}
      SetSilent silent
    ${ElseIfNot} ${Silent}
      InitPluginsDir
      File /oname=$PLUGINSDIR\PrimeSetup.exe "${PROJECT_DIR}\installer\bin\Release\net48\PrimeSetup.exe"
      File /oname=$PLUGINSDIR\PrimeSetup.exe.config "${PROJECT_DIR}\installer\bin\Release\net48\PrimeSetup.exe.config"
      StrCpy $1 "auto"
      ${If} ${isForAllUsers}
        StrCpy $1 "all"
      ${ElseIf} ${isForCurrentUser}
        StrCpy $1 "current"
      ${EndIf}
      ClearErrors
      ExecWait '"$PLUGINSDIR\PrimeSetup.exe" "$EXEPATH" "${VERSION}" "${APP_64_UNPACKED_SIZE}" "${INSTALL_REGISTRY_KEY}" "${APP_EXECUTABLE_FILENAME}" "$1"' $0
      ${If} ${Errors}
        MessageBox MB_ICONSTOP|MB_OK "Не удалось открыть мастер установки PRIME RP. Проверьте наличие .NET Framework 4.8."
        SetErrorLevel 2
      ${Else}
        SetErrorLevel $0
      ${EndIf}
      Quit
    ${EndIf}
  !endif
!macroend

# electron-builder reads /D through StdUtils, which truncates unquoted paths
# at the first space. Use the complete quoted value from the wizard instead.
!macro customInit
  ${GetParameters} $R0
  ${GetOptions} $R0 "/PRIMEWIZARD" $R1
  ${IfNot} ${Errors}
    ${GetOptions} $R0 "/PRIMEPATH=" $R1
    ${If} ${Errors}
    ${OrIf} $R1 == ""
      SetErrorLevel 3
      Quit
    ${EndIf}
    StrCpy $INSTDIR "$R1"
  ${EndIf}
  ClearErrors
!macroend
