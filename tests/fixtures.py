"""Generate synthetic plates in a fresh folder for Windows integration checks."""
import sys
from pathlib import Path
import numpy as np
import tifffile
from PIL import Image

root = Path(sys.argv[1])
root.mkdir()
rng = np.random.default_rng(17)
for i in range(18):
    y, x = np.mgrid[0:450, 0:720]
    a, b = rng.integers(50, 245, (2, 3))
    t = (x / 720 + y / 450) / 2
    t = np.where((x - i * 50) ** 2 + (y - 250) ** 2 < 40000, 1 - t, t)
    arr = a + (b - a) * t[:, :, None]
    picture = Image.fromarray(arr.astype('uint8'))
    if i % 4 == 1:
        picture = picture.transpose(Image.Transpose.ROTATE_90)
    exif = Image.Exif()
    exif[0x4746] = 4
    exif[0x110] = 'PhotoCull test'
    picture.save(root / f'frame{i:02}.jpg', exif=exif)
(root / 'frame03.jpg').write_bytes((root / 'frame02.jpg').read_bytes())
for ext in ('png', 'tif', 'webp'):
    picture.save(root / ('plate.' + ext))
(root / 'frame00.xmp').write_text(
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    '<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" '
    'xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" '
    'xmp:Rating="3" crs:Exposure2012="+0.55"/></rdf:RDF>', encoding='utf8')
raw = rng.integers(64, 4095, size=(640, 960), dtype=np.uint16)
tifffile.imwrite(root / 'frame00.dng', raw, photometric=32803, metadata=None,
                 extratags=[
                     (50706, 'B', 4, (1, 4, 0, 0), False),
                     (50707, 'B', 4, (1, 1, 0, 0), False),
                     (50708, 's', 0, 'Test camera', False),
                     (33421, 'H', 2, (2, 2), False),
                     (33422, 'B', 4, (0, 1, 1, 2), False),
                     (50717, 'I', 1, 4095, False),
                     (50778, 'H', 1, 21, False),
                     (50721, '2i', 9, tuple(v for i in range(9) for v in (int(i%4==0), 1)), False)])
for i in range(1000):
    (root / f'stress{i:04}.jpg').write_bytes((root / f'frame{i%18:02}.jpg').read_bytes())
picture.resize((6064, 4040)).save(root / 'frame10.jpg', exif=exif)

# A valid RGB preview with a truncated raw plane reproduces RAW preview-only workflows.
decode = root / 'decode'
decode.mkdir()
unpaired = decode / 'a.dng'
with tifffile.TiffWriter(unpaired) as writer:
    tags = [(50706, 'B', 4, (1, 4, 0, 0), False),
            (50707, 'B', 4, (1, 1, 0, 0), False),
            (50708, 's', 0, 'Test camera', False),
            (50717, 'I', 1, 4095, False),
            (50778, 'H', 1, 21, False),
            (50721, '2i', 9, tuple(v for i in range(9) for v in (int(i%4==0), 1)), False)]
    writer.write(np.asarray(picture.resize((576, 384))), photometric=2, subfiletype=1,
                 metadata=None, extratags=tags)
    writer.write(raw, photometric=32803, metadata=None, subfiletype=0, extratags=tags + [
        (33421, 'H', 2, (2, 2), False), (33422, 'B', 4, (0, 1, 1, 2), False)])
unpaired.write_bytes(unpaired.read_bytes()[:-1000000])
(decode / 'b.dng').write_bytes(unpaired.read_bytes())
(decode / 'b.jpg').write_bytes((root / 'frame02.jpg').read_bytes())
(decode / 'c.dng').write_bytes(b'no readable image')
(decode / 'd.dng').write_bytes((root / 'frame00.dng').read_bytes())
