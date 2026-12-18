# SPDX-FileCopyrightText: 2026 科学城春蕾学校 信息科技李老师
# SPDX-License-Identifier: Zlib
param(
  [Parameter(Mandatory=$true)][string]$NodePath,
  [Parameter(Mandatory=$true)][string]$ProjectRoot
)
$ErrorActionPreference = 'Stop'
$ProjectRoot = [IO.Path]::GetFullPath($ProjectRoot)
$NodePath = if ($NodePath -eq 'node') { 'node' } else { [IO.Path]::GetFullPath($NodePath) }
$secure = Read-Host '请设置局域网教师端专用密码（至少10位，不会写入文件）' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure.Dispose() }
if ([string]::IsNullOrWhiteSpace($password) -or $password.Length -lt 10) {
  $password = $null
  throw '教师密码至少需要10位，请重新运行 start-teacher-lan.bat。'
}
Set-Location -LiteralPath $ProjectRoot
$env:ADMIN_PASSWORD = $password
$env:TEACHER_HOST = '0.0.0.0'
Remove-Item Env:TYPEHERO_LOOPBACK -ErrorAction SilentlyContinue
try { & $NodePath (Join-Path $ProjectRoot 'scripts\launch.js') '--teacher' }
finally { $env:ADMIN_PASSWORD = ''; $password = $null }
