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
& "$PSScriptRoot/build-nikon.ps1"
$model = '.build/mobilenetv2-12.onnx'
if (!(Test-Path $model)) {
    curl.exe --retry 3 -fLsS 'https://media.githubusercontent.com/media/onnx/models/c5cae0f1942c8d7727372c7b1f6b485aa39e4421/validated/vision/classification/mobilenet/model/mobilenetv2-12.onnx' -o $model
    if ($LASTEXITCODE) { throw 'MobileNet download failed' }
}
if ((Get-FileHash $model).Hash -ne 'C0C3F76D93FA3FD6580652A45618618A220FCED18BABF65774ED169DE0432AD5') {
    throw 'MobileNet checksum mismatch'
}
function Get-ModelAsset($name,$url,$digest) {
    $file = Join-Path .build $name
    if (!(Test-Path $file)) {
        curl.exe --retry 3 -fLsS $url -o "$file.part"
        if ($LASTEXITCODE -or (Get-FileHash "$file.part").Hash -ne $digest) { throw "$name download failed" }
        Move-Item -LiteralPath "$file.part" -Destination $file
    }
    if ((Get-FileHash $file).Hash -ne $digest) { throw "$name checksum mismatch" }
}
Get-ModelAsset 'mesh.onnx' 'https://huggingface.co/t9749/mediapipe-face-landmarker-onnx/resolve/5c3cc92b90fee044d05504404ed52983b3fd8eab/face_landmarks_detector.onnx' '3cdfb2d9d9b3cfea1420e399e4a580b020083f91440ca68d3682bd0f2626a2e3'
Get-ModelAsset 'model.yml' 'https://raw.githubusercontent.com/opencv/opencv_contrib/4.12.0/modules/quality/samples/brisque_model_live.yml' '4c44c7eec9e5139830c0bb0e4a044c9cd351ba5bbc9e3798beca3243e2782ff4'
Get-ModelAsset 'range.yml' 'https://raw.githubusercontent.com/opencv/opencv_contrib/4.12.0/modules/quality/samples/brisque_range_live.yml' 'a18427f4f7ad087524bd0d63389649a3899b51ca6d44a4d5f8d8171f1f914a9c'
Get-ModelAsset 'yunet.onnx' 'https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet/face_detection_yunet_2023mar.onnx' '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4'
Get-ModelAsset 'yolox.onnx' 'https://media.githubusercontent.com/media/opencv/opencv_zoo/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/object_detection_yolox/object_detection_yolox_2022nov.onnx' 'c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063'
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
if (!(Test-Path '.wix/extensions/WixToolset.UI.wixext/5.0.2')) {
    .build/wix/wix.exe extension add WixToolset.UI.wixext/5.0.2
    if ($LASTEXITCODE) { throw 'WiX UI installation failed' }
}
.build/wix/wix.exe build packaging/PhotoCull.wxs -ext WixToolset.UI.wixext -culture zh-CN -arch x64 -d "Version=$version" -d "Source=$dest" -intermediateFolder "$stage/obj" -o "$stage/$msi"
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
