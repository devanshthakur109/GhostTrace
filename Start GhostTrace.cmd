@echo off
setlocal
cd /d "%~dp0"
title GhostTrace - Local development
if not exist node_modules\.bin\vite.cmd (
  echo Dependencies are missing. Open PowerShell here and run npm.cmd ci first.
  pause
  exit /b 1
)
if not exist client\public\sdk\ghosttrace.js (
  call npm.cmd run build:sdk
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Starting GhostTrace. Wait for the "GhostTrace ready" message.
echo Keep this window open while using the app. Press Ctrl+C to stop it.
call npm.cmd run dev
if errorlevel 1 pause
