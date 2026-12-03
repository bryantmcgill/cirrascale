@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0install-windows.ps1" %*
set "CCR_INSTALL_EXIT=%ERRORLEVEL%"
if not "%CCR_INSTALL_EXIT%"=="0" (
  echo.
  echo Setup stopped. See the error above and the project README.
)
pause
exit /b %CCR_INSTALL_EXIT%
