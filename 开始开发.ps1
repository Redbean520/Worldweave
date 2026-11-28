$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:PATH = "$env:USERPROFILE/.cargo/bin;$env:PATH"
npm run tauri dev
