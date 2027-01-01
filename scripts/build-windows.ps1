$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$archive = '.build/raw.zip'
$hash = '4E2213A0B10E32199A30B9114A61376CDB40F94DF861262B4A6DCA659701276B'
New-Item -Type Directory -Force .build,artifacts | Out-Null
if (!(Test-Path $archive)) {
    curl.exe --retry 3 -fLsS 'https://www.libraw.org/data/LibRaw-0.22.3-Win64.zip' -o $archive
    if ($LASTEXITCODE) { throw 'LibRaw download failed' }
}
if ((Get-FileHash -Algorithm SHA256 $archive).Hash -ne $hash) { throw 'LibRaw checksum mismatch' }
Expand-Archive -LiteralPath $archive -DestinationPath '.build/raw' -Force
$model = '.build/mobilenetv2-12.onnx'
if (!(Test-Path $model)) {
    curl.exe --retry 3 -fLsS 'https://media.githubusercontent.com/media/onnx/models/c5cae0f1942c8d7727372c7b1f6b485aa39e4421/validated/vision/classification/mobilenet/model/mobilenetv2-12.onnx' -o $model
    if ($LASTEXITCODE) { throw 'MobileNet download failed' }
}
if ((Get-FileHash $model).Hash -ne 'C0C3F76D93FA3FD6580652A45618618A220FCED18BABF65774ED169DE0432AD5') {
    throw 'MobileNet checksum mismatch'
}
$dest = 'artifacts/PhotoCull-0.2.0'
dotnet publish src/PhotoCull -c Release -r win-x64 --self-contained true -o $dest
if ($LASTEXITCODE) { throw 'Publish failed' }
$dotnet = Split-Path (Get-Command dotnet).Source
Copy-Item "$dotnet/LICENSE.txt" "$dest/Licenses/dotnet.txt"
Copy-Item "$dotnet/ThirdPartyNotices.txt" "$dest/Licenses/dotnet-notices.txt"
$zip = 'artifacts/PhotoCull-0.2.0-win-x64.zip'
Compress-Archive -Path $dest -DestinationPath $zip -Force
Get-FileHash -Algorithm SHA256 $zip
