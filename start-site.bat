@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
if not exist .env (
  copy .env.example .env >nul
  echo.
  echo Created .env. Fill TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, then run again.
  notepad .env
  pause
  exit /b 1
)
npm start
pause
