!macro customInstall
  DetailPrint "Installing NetBird 0.74.7 service..."
  ExecWait '"$SYSDIR\msiexec.exe" /i "$INSTDIR\resources\netbird\netbird_installer_0.74.7_windows_amd64.msi" /qn /norestart' $0

  ${If} $0 == 3010
    DetailPrint "NetBird installed. Windows must be restarted before it is available."
    SetRebootFlag true
  ${ElseIf} $0 != 0
    MessageBox MB_ICONSTOP "NetBird installation failed with exit code $0. Re-run the Paseo installer as an administrator."
    Abort
  ${EndIf}

  IfFileExists "$PROGRAMFILES64\Netbird\netbird.exe" netbird_installed
  MessageBox MB_ICONSTOP "NetBird installation completed but netbird.exe was not found. Re-run the Paseo installer as an administrator."
  Abort

netbird_installed:
!macroend
