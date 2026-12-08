@echo off
setlocal
title Generic Audio Editor (HIGH QUALITY) - Installer
set "GH_REPO=TheREALPendrive/GAE"

echo ================================================================
echo   Generic Audio Editor (HIGH QUALITY) - Direct Setup
echo   Repository: https://github.com/%GH_REPO%
echo ================================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; " ^
  "$repo = '%GH_REPO%'; " ^
  "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
  "if (-not (Test-Path $desktop)) { New-Item -ItemType Directory -Path $desktop -Force | Out-Null }; " ^
  "$exeDest = Join-Path $desktop 'Generic Audio Editor(HIGH QUALITY).exe'; " ^
  "$exePart = $exeDest + '.assemble.part'; " ^
  "Write-Host '[1/3] Downloading Generic Audio Editor(HIGH QUALITY).exe to Desktop...'; " ^
  "Add-Type -AssemblyName System.Net.Http; " ^
  "Add-Type -AssemblyName System.IO.Compression.FileSystem; " ^
  "$client = New-Object System.Net.Http.HttpClient; " ^
  "$client.Timeout = [TimeSpan]::FromMinutes(15); " ^
  "$client.DefaultRequestHeaders.UserAgent.ParseAdd('GenericAudioEditorInstaller/1.0'); " ^
  "function Get-File($u, $dest, $label) { " ^
  "  $part = $dest + '.' + [Guid]::NewGuid().ToString('N') + '.part'; " ^
  "  try { " ^
  "    $resp = $client.GetAsync($u, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult(); " ^
  "    $resp.EnsureSuccessStatusCode() | Out-Null; " ^
  "    $tot = $resp.Content.Headers.ContentLength; " ^
  "    $net = $resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult(); " ^
  "    $fs = [System.IO.File]::Open($part, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write); " ^
  "    $buf = New-Object byte[] 65536; $rec = 0L; $sw = [System.Diagnostics.Stopwatch]::StartNew(); " ^
  "    while (($r = $net.Read($buf, 0, $buf.Length)) -gt 0) { " ^
  "      $fs.Write($buf, 0, $r); $rec += $r; " ^
  "      if ($sw.ElapsedMilliseconds -ge 350) { " ^
  "        $mb = [math]::Round($rec / 1MB, 1); " ^
  "        if ($tot -gt 0) { $pct = [math]::Round(($rec * 100.0) / $tot, 0); $totMb = [math]::Round($tot / 1MB, 1); Write-Host ('  ' + $label + ': ' + $mb + ' / ' + $totMb + ' MB (' + $pct + ' pct)') } " ^
  "        else { Write-Host ('  ' + $label + ': ' + $mb + ' MB') } " ^
  "        $sw.Restart() " ^
  "      } " ^
  "    } " ^
  "    $fs.Close(); $net.Close(); " ^
  "    Move-Item -Path $part -Destination $dest -Force " ^
  "  } finally { if (Test-Path $part) { Remove-Item $part -Force -ErrorAction SilentlyContinue } } " ^
  "}; " ^
  "$p1 = Join-Path $env:TEMP ('gae_p1_' + [Guid]::NewGuid().ToString('N') + '.part'); " ^
  "$p2 = Join-Path $env:TEMP ('gae_p2_' + [Guid]::NewGuid().ToString('N') + '.part'); " ^
  "try { " ^
  "  Get-File ('https://github.com/' + $repo + '/releases/latest/download/GAE.part1') $p1 'App (Part 1/2)'; " ^
  "  Get-File ('https://github.com/' + $repo + '/releases/latest/download/GAE.part2') $p2 'App (Part 2/2)'; " ^
  "  Write-Host '  Assembling Generic Audio Editor(HIGH QUALITY).exe...'; " ^
  "  $outFs = [System.IO.File]::Open($exePart, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write); " ^
  "  try { " ^
  "    foreach ($pf in @($p1, $p2)) { $inFs = [System.IO.File]::OpenRead($pf); try { $inFs.CopyTo($outFs) } finally { $inFs.Dispose() } } " ^
  "  } finally { $outFs.Dispose() }; " ^
  "  if ((Get-Item $exePart).Length -lt 50MB) { throw 'Assembled executable is unexpectedly small.' }; " ^
  "  Move-Item -Path $exePart -Destination $exeDest -Force " ^
  "} finally { Remove-Item $p1, $p2, $exePart -Force -ErrorAction SilentlyContinue }; " ^
  "$toolsDir = Join-Path $env:LOCALAPPDATA 'TrackBench\tools'; " ^
  "New-Item -ItemType Directory -Path $toolsDir -Force | Out-Null; " ^
  "$ff = Join-Path $toolsDir 'ffmpeg.exe'; $fp = Join-Path $toolsDir 'ffprobe.exe'; $yt = Join-Path $toolsDir 'yt-dlp.exe'; " ^
  "if (-not (Test-Path $ff) -or -not (Test-Path $fp)) { " ^
  "  Write-Host '[2/3] Installing FFmpeg + FFprobe...'; " ^
  "  $zip = Join-Path $env:TEMP ('gae_ffmpeg_' + [Guid]::NewGuid().ToString('N') + '.zip'); " ^
  "  $mirrors = @('https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip', 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'); " ^
  "  $ok = $false; " ^
  "  foreach ($m in $mirrors) { try { Get-File $m $zip 'FFmpeg'; $ok = $true; break } catch { Write-Host ('  Mirror failed: ' + $_.Exception.Message) } } " ^
  "  if (-not $ok) { throw 'Failed to download FFmpeg.' }; " ^
  "  $arc = [System.IO.Compression.ZipFile]::OpenRead($zip); " ^
  "  try { " ^
  "    foreach ($e in $arc.Entries) { " ^
  "      if ([string]::IsNullOrEmpty($e.Name)) { continue }; " ^
  "      $fn = [System.IO.Path]::GetFileName($e.FullName); " ^
  "      if ($fn -ieq 'ffmpeg.exe') { [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $ff, $true) } " ^
  "      elseif ($fn -ieq 'ffprobe.exe') { [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, $fp, $true) } " ^
  "    } " ^
  "  } finally { $arc.Dispose(); if (Test-Path $zip) { Remove-Item $zip -Force -ErrorAction SilentlyContinue } } " ^
  "} else { Write-Host '[2/3] FFmpeg + FFprobe already installed.' }; " ^
  "if (-not (Test-Path $yt)) { " ^
  "  Write-Host '[3/3] Installing yt-dlp.exe...'; " ^
  "  Get-File 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' $yt 'yt-dlp' " ^
  "} else { Write-Host '[3/3] yt-dlp already installed.' }; " ^
  "Write-Host ''; Write-Host ('Installed Desktop App -> ' + $exeDest); " ^
  "Write-Host ('Installed Media Tools -> ' + $toolsDir); " ^
  "Start-Process -FilePath $exeDest"

if errorlevel 1 (
    echo.
    echo Installation failed. Check your internet connection and try again.
    pause
    exit /b 1
)
exit /b 0
