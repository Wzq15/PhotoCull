# 相似分组复测（#9）

Windows 11 x64，Core Ultra 7 255H，.NET 10 Release，内置 MobileNetV2，CPU 推理。以 9a29f6a 的 Analysis.cs 为对照，其他条件保持一致。每次用新样本目录和空缩略图缓存，每一对单独调用一次 `Analysis.Run`。同一张基图用于多组，不能把十张一起送入分组。

## 五组必测样本

每行两张，编号为 JPG 文件名。括号内为 best，分开表示没有输出这对的组。每次 skipped 都是 0。

| 输入 | 预期 | 原下限 0.84 | 新下限 0.90 |
|---|---|---|---|
| 00、01 完全重复 | 同组 | 同组（00） | 同组（00） |
| 10、11 亮度降 3% | 同组 | 同组（10） | 同组（10） |
| 20、21 横图与旋转 90° 的竖图 | 分开 | 分开 | 分开 |
| 30、31 相同背景与颜色，椭圆换成三角形 | 分开 | 误合并（30） | 分开 |
| 40、41 原图与轻微高斯模糊 | 同组，原图优先 | 同组（40） | 同组（40） |

用 Stopwatch 从第一组开始到第五组返回，含五次会话创建及缩略图生成，单次对照 346 毫秒，修改后 351 毫秒。样本太少，不能据此比较速度。误合并由 1 对降到 0 对，两次均无漏合并。

另测六对。将基图分别水平循环平移 2 像素、提亮 7%、模糊半径改为 2、只将椭圆右移 25 像素，前后都能合并。把椭圆换成同色矩形或五边形，原来两对都误合并，调整后均分开。三种误合并的向量相似度约为 0.854、0.865 和 0.879。保留原画幅和色差条件，只提高向量相似度下限。这些合成图共用背景，不能代表实拍准确率。阈值提高可能拆散动作、光线变化较大的真实连拍。

## 重建输入

用 Pillow 12.2 在空目录运行。每个子目录单独打开并分析，按文件名顺序核对成员和候选。

```python
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

bg = Image.new("RGB", (720, 450), "#24364d")
d = ImageDraw.Draw(bg)
for i in range(20, 720, 40):
    d.rectangle((i, 20, i+14, 100+i%150), fill="#e7be56")
for i in range(15, 440, 20):
    d.line((0, i, 719, i), fill="#3e6273", width=3)
d.rectangle((220, 110, 500, 375), fill="#213745")
a, b = bg.copy(), bg.copy()
ImageDraw.Draw(a).ellipse((245, 130, 480, 360), fill="#e45a41")
ImageDraw.Draw(b).polygon([(250, 340), (370, 120), (480, 340)], fill="#e45a41")
cases = [a, ImageEnhance.Brightness(a).enhance(.97),
         a.transpose(Image.Transpose.ROTATE_90), b, a.filter(ImageFilter.GaussianBlur(1.5))]
for i, other in enumerate(cases):
    folder = Path(f"case{i}")
    folder.mkdir()
    for j, photo in enumerate([a, other]):
        exif = Image.Exif()
        exif[0x4746] = 4
        photo.save(folder / f"{i}{j}.jpg", quality=94, exif=exif)
```

## 中断与人工操作

- 单张分析在最后一次进度回调里取消，原实现会返回结果，修复后抛出取消异常。两张重复图中间插入一组双文件损坏样本，跳过 1 组，其余仍成组。
- 在隔离的 Windows 界面测试中，从 1021 组的目录开始分析，切换到 18 张的目录，未显示旧组。停止、关掉 AI 后，人工分类、颜色和星级仍可调整。
- 仅在临时测试包中暂时移开模型，确认分析失败有提示，仍可人工操作，随后恢复模型。分析前后合成照片的 SHA-256 和最后写入时间一致。
- best 来自缩略图边缘强度。纹理、噪声也可能得高分。是否合焦仍需放大查看，未验证真实人像和连拍。
