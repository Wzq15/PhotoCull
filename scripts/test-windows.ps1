param([switch]$WithUI,[switch]$Stress)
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
$previousStress = $env:PHOTOCULL_STRESS
try {
    if ($Stress) { $env:PHOTOCULL_STRESS = '1' }
    $timeout = if ($env:PHOTOCULL_STRESS -eq '1') { 1800000 } else { 240000 }
    $process = Start-Process '.build/test/PhotoCull.exe' -ArgumentList $testArgs -WindowStyle Hidden -PassThru
} finally {
    $env:PHOTOCULL_STRESS = $previousStress
}
if (!$process.WaitForExit($timeout)) { throw "Test timed out. Log: $dir/checks.log" }
Get-Content "$dir/checks.log" -Encoding utf8
if ($process.ExitCode) { throw 'Checks failed' }
