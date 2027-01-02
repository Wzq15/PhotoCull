# Build the HE decoder from the unmodified upstream sources. Keep the normal
# decoder at its stable version for all other cameras and for thumbnail reads.
$ErrorActionPreference = 'Stop'
$revision = 'fcee3c438e3a813373bb74dc8ffea75969a54c34'
$hash = 'B188E74596B3EAED15BE5A03C8B67F1A0EDB79BD9D45F534837E4AB36AA8157C'
$archive = '.build/nikon-source.zip'
New-Item -ItemType Directory -Force .build | Out-Null
if (!(Test-Path -LiteralPath $archive)) {
    curl.exe -fLsS --retry 3 "https://codeload.github.com/LibRaw/LibRaw/zip/$revision" -o $archive
    if ($LASTEXITCODE) { throw 'LibRaw HE source download failed' }
}
if ((Get-FileHash -Algorithm SHA256 $archive).Hash -ne $hash) { throw 'LibRaw HE source checksum mismatch' }
if ((g++ -dumpmachine) -ne 'x86_64-w64-mingw32') { throw 'Install MinGW-w64 x64 and add its bin folder to PATH' }
$target = (Resolve-Path .build).Path
$work = Join-Path $target ("nikon-" + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $archive -DestinationPath $work
Push-Location (Join-Path $work "LibRaw-$revision")
try {
    # Build the upstream source list with thread support and no extra runtime DLLs.
    $sources=((Get-Content -LiteralPath Makefile.am -Raw) -replace '\\\r?\n',' ') -split "\r?\n" | Where-Object { $_ -match '^lib_libraw_a_SOURCES\s*=' }
    $units=[regex]::Matches($sources,'src/[a-zA-Z0-9_/.-]+\.cpp') | ForEach-Object { $_.Value }
    if($units.Count -lt 60 -or $units -notcontains 'src/decoders/nikonhe.cpp'){throw 'Invalid decoder sources'}
    $rules=@'
objects := $(sources:.cpp=.o)
libraw_he.dll: $(objects)
	g++ -shared -static -s -o $@ $(objects) -lws2_32
%.o: %.cpp
	g++ -O2 -DNDEBUG -I. -DLIBRAW_BUILDLIB -Wno-deprecated-declarations -c $< -o $@
'@
    ("sources := "+($units -join ' ')+"`n"+$rules) | Set-Content -Encoding ascii -LiteralPath PhotoCull.mk
    mingw32-make.exe -s -f PhotoCull.mk -j 6
    if($LASTEXITCODE){throw 'Nikon decoder build failed'}
    Copy-Item -LiteralPath libraw_he.dll -Destination $target -Force
    Copy-Item -LiteralPath COPYRIGHT -Destination (Join-Path $target 'LibRaw-HE-COPYRIGHT.txt') -Force
} finally {
    Pop-Location
}
