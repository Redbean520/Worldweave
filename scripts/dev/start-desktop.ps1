$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')
$env:PATH = "$env:USERPROFILE/.cargo/bin;$env:PATH"
npm run tauri dev
