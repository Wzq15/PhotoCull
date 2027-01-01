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
$project = [xml](Get-Content src/PhotoCull/PhotoCull.csproj -Raw)
$version = [string]$project.Project.PropertyGroup[0].Version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Missing app version' }
$stage = ".build/pack-$([guid]::NewGuid().ToString('N'))"
$dest = "$stage/PhotoCull"
dotnet publish src/PhotoCull -c Release -r win-x64 --self-contained true -o "$stage/publish" -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true -p:DebugType=None -p:DebugSymbols=false
if ($LASTEXITCODE) { throw 'Publish failed' }
New-Item -ItemType Directory -Path $dest | Out-Null
Copy-Item "$stage/publish/PhotoCull.exe" $dest
Copy-Item "$stage/publish/Licenses" -Destination $dest -Recurse
$dotnet = Split-Path (Get-Command dotnet).Source
Copy-Item "$dotnet/LICENSE.txt" "$dest/Licenses/dotnet.txt"
Copy-Item "$dotnet/ThirdPartyNotices.txt" "$dest/Licenses/dotnet-notices.txt"
$zip = "PhotoCull-$version-Windows-x64-Portable.zip"
$msi = "PhotoCull-$version-Windows-x64-Setup.msi"
Compress-Archive -Path $dest -DestinationPath "$stage/$zip"
if (!(Test-Path '.build/wix/wix.exe')) {
    dotnet tool install wix --version 5.0.2 --tool-path .build/wix
    if ($LASTEXITCODE) { throw 'WiX installation failed' }
}
.build/wix/wix.exe build packaging/PhotoCull.wxs -arch x64 -d "Version=$version" -d "Source=$dest" -intermediateFolder "$stage/obj" -o "$stage/$msi"
if ($LASTEXITCODE) { throw 'MSI build failed' }
$out = "artifacts/v$version"
New-Item -ItemType Directory -Force $out | Out-Null
$lines = foreach ($asset in $msi,$zip) {
    Copy-Item "$stage/$asset" -Destination $out -Force
    $hash = (Get-FileHash "$out/$asset" -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $asset"
}
$lines | Set-Content "$out/SHA256SUMS.txt" -Encoding ascii
$lines
