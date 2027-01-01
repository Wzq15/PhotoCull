# 星级与配对复测（#8）

在 Windows x64 的独立临时目录用合成样本执行 `Catalog.Scan` 和 `Catalog.ReadInfo`。每个目录单独扫描，使用新的文件名和缓存。下表均为实际结果。

| 输入与预期 | 实测 |
|---|---|
| 同目录 A.dng、A.jpg、A.xmp，依次给 2、4、3 星，应合成一组并保留三项 | 一组，`primary=2`、`partner=4`、`side=3` |
| X.DNG 和 x.jpeg 另有内嵌 XMP 1 和 5 星，其余同上 | 一组，除上述三项还有 `primaryXmp=1`、`partnerXmp=5`，没有互相覆盖 |
| 另一个目录只有 A.JPG | 独立 ID，无配对 |
| amb.dng、amb.cr3、amb.jpeg 同名 | 三个独立项，均标明歧义且没有配对 |
| RAW 明确 0 星、JPEG 无评分、无旁车 | `primary=0`，没有 `partner` 和 `side` 评分键 |
| 旁车明确 0 星 | `side=0` |
| 旁车 XML 截断，或同一描述同时用属性和元素写入 4、3 星 | 有 `error`，不取 `side`，配对仍可读 |
| 旁车评分为 8，或未识别的 RAW 容器前部仅有 `xmp:Rating="-3"` | 修复前分别被当成无评分、返回负三星。修复后无效值不参与评级，返回对应错误信息 |

## 复现

1. 在 `tests/fixtures.py` 的本地副本用同样方式生成 DNG，在 extratags 追加 `(0x4746, 'H', 1, 2, False)`。JPEG 保留 EXIF 4 星，旁车沿用 3 星。无评分时省去对应标签。
2. 内嵌 XMP 采用旁车的 RDF 结构，外层包上 `<x:xmpmeta xmlns:x="adobe:ns:meta/">` 和相应结束标签。两份 XML 分别设 1、5 星，编码为 UTF-8 字节。DNG 追加 `(700, 'B', len(packet), packet, False)`，JPEG 用 Pillow 的 `xmp=packet` 保存。
3. 变更旁车时只操作合成副本。每次重新扫描，按键核对字典，不用界面汇总分代替来源值。读取前后核对样本内容 SHA-256 和最后写入时间，均未变化。

空缺项包括厂商私有评分、真实相机压缩模式和扩展 XMP。未识别容器的字节匹配只覆盖文件前 128 KiB，不保证识别任意 RAW。

在隔离的组合版界面检查中，先本地改为 5 星，再将测试旁车改为损坏 XML 并重开目录。旁车显示读取错误，本地记录和有效评分仍是 5。
