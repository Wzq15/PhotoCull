param([switch]$WithUI)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
dotnet build src/PhotoCull -c Release -r win-x64 --self-contained true -p:RunChecks=true -o .build/test
if ($LASTEXITCODE) { throw 'Test build failed' }
$dir = ".build/$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $dir | Out-Null
python tests/fixtures.py "$dir/samples"
if ($LASTEXITCODE) { throw 'Fixture generation failed' }
$testArgs = @($dir)
if ($WithUI) { $testArgs += 'gui' }
$process = Start-Process '.build/test/PhotoCull.exe' -ArgumentList $testArgs -WindowStyle Hidden -PassThru
if (!$process.WaitForExit(120000)) { throw 'Test timed out' }
Get-Content "$dir/checks.log" -Encoding utf8
if ($process.ExitCode) { throw 'Checks failed' }
