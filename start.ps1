# DentalLab PRO — Запуск однією командою (PostgreSQL + API + Web)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== DentalLab PRO — Запуск локальної системи ===" -ForegroundColor Cyan

if (-not (Test-Path "node_modules")) {
  Write-Host "Встановлення залежностей..." -ForegroundColor Yellow
  npm install
}

Write-Host "Збірка спільного ядра..." -ForegroundColor Yellow
npm run build:shared

Write-Host "Запуск PostgreSQL + API (4000) + Web (5173)..." -ForegroundColor Green
Write-Host "Відкрийте у браузері: http://localhost:5173" -ForegroundColor Cyan
npm run dev
