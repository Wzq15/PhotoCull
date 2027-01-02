# PhotoCull 开发交接文档（HANDOFF）

本文档用于在多人或多编程助手之间交接 PhotoCull Windows 版开发状态。接手前请同时阅读 [AGENTS.md](AGENTS.md)、[README.md](README.md)、[ARCHITECTURE.md](ARCHITECTURE.md)、[ROADMAP.md](ROADMAP.md) 和 [参与指南](CONTRIBUTING.md)。

---

## 1. 版本与分支基线

| 项目 | 当前值 |
| --- | --- |
| 仓库 | `Wzq15/PhotoCull` |
| 目标版本 | `v0.4.3` |
| 上一正式基线 | `v0.4.2`（提交 `21d58aa`） |
| 开发分支 | `fix/windows-043` |
| 桌面框架 | C# / .NET 10 / WPF + WebView2 |
| RAW 解码 | LibRaw 0.22.3（常规）+ 独立编译 `libraw_he.dll`（尼康 HE/HE\*） |
| 本地 AI | MobileNetV2（相似分组）、YOLOX + BRISQUE + 局部指标（技术评分）、YuNet + MediaPipe（闭眼复核） |
| 分发格式 | Windows x64 MSI 安装包 + 便携版 ZIP + `SHA256SUMS.txt` |

---

## 2. v0.4.3 已完成改动与根因记录

### P0 — 已知 Bug 修复

1. **#24 统一 XMP 星级读取与导出归属校验**
   - **根因**：`Catalog.ReadInfo` 仅检查 `field.Parent` 属性，未检查 `rdf:RDF` 唯一性、外层包装节点（非 `x:xmpmeta`）及 `<xmp:Rating>` 附加属性（如 `rdf:resource`），导致异常旁车在浏览时被读成有效星级、导出时又被 `Transfer.Rated` 拒绝。
   - **修复**：在 [Catalog.cs](src/PhotoCull/Catalog.cs) 抽取统一的 `Catalog.InspectSidecar(XDocument)`，[Transfer.cs](src/PhotoCull/Transfer.cs) 与 `Catalog.ReadInfo` 共用同一套结构与归属校验；遇到多份 `rdf:RDF`、非 `x:xmpmeta` 包裹、非空 `rdf:about` / `rdf:ID` / `rdf:nodeID`、带非命名空间属性的评分元素时，浏览端统一报告 `error` 且不返回旁车星级，导出端整组跳过并保护原文件。

2. **#25 相似组内显式排序不再被技术分覆盖**
   - **根因**：[app.js](src/PhotoCull/UI/app.js) 的 `filterShots()` 在 `burst || group` 时无条件按技术分重排 `visible`，覆盖了用户通过右上角下拉框选择的「文件名」「拍摄时间」「星级 ↓」。
   - **修复**：引入 `groupSortOverride` 状态——进入相似组时仍保持默认技术分降序（保护原有高分优先体验），用户显式切换排序下拉框后立即按所选规则排序；「仅前三张」（基于 `p.rank`）和「对比前两张」（显式按技术分取前二）仍严格按技术分选取。

3. **#26 闭眼强制复查失败后不再保留旧有效结果**
   - **根因**：[app.js](src/PhotoCull/UI/app.js) 的 `analysis` / `analysisError` 处理未消费闭眼任务的 `failures`，导致强制复查解码失败后旧的 `p.eye` 仍留在「疑似闭眼」筛选和右栏人脸跳转按钮中。
   - **修复**：闭眼任务完成后遍历 `m.failures`，仅清理本批失败目标的过期 `p.eye` 并写入 `p.eyeError`，右栏显示明确错误与「重新检查」按钮；重试成功后自动清除 `p.eyeError`；其他未在失败列表中的照片及所有人工星级、分类、标记完全不受影响。

### P0/P1 — 色彩还原、性能与稳定性

4. **修复 RAW 原图解码色彩与亮度剧变 + ICC 色彩管理**
   - **根因**：`Raw.Read` 与 `Raw.ReadHe` 调用 `libraw_dcraw_process` 前未设置任何参数，LibRaw 默认关闭机内白平衡（`use_camera_wb = 0`）、开启自动拉亮（`no_auto_bright = 0`）、使用 BT.709 Gamma；此外非 sRGB 图片在预览重编码时被剥离 ICC。
   - **修复**：在 [Pictures.cs](src/PhotoCull/Pictures.cs) 中为 `libraw.dll` 与 `libraw_he.dll` 统一增加 `ConfigureColor()`——读取并应用机内白平衡 `cam_mul`、关闭自动拉亮、设为标准 sRGB 输出与 Gamma（`1/2.4, 12.92`）、高光设为混合恢复（`2`）；缩略图/预览阶段通过 `ColorConvertedBitmap` 安全转换非 sRGB ICC 至 sRGB；配对 JPEG 直接原字节透传免二次压缩；系统 RAW Codec 回退路径增加已旋转检测，避免竖拍二次旋转。

5. **过期解码取消与内存及时释放**
   - [Studio.cs](src/PhotoCull/Studio.cs) 新增独立 `viewScope` 取消令牌与 `cancelView` 消息：快速翻页或退出大图时立即取消过期的高清解码请求，避免占满 `Large` 并发槽；
   - [Pictures.cs](src/PhotoCull/Pictures.cs) 调小 `Pictures.Limit` 时立即裁剪内存缓存，切换目录调用 `ClearRecent()`，解码出的 `BitmapSource` 全部 `Freeze()` 释放跨线程亲和性，单张超过上限时跳过缓存不触发误淘汰。

6. **AI 子进程异常恢复不再连坐整批任务**
   - [AnalysisQueue.cs](src/PhotoCull/AnalysisQueue.cs) 将回退设备隔离到单张失败照片（连续 3 次以上进程恢复才整批降级，连续 4 张照片失败才中止），避免单张坏图把剩余几千张永久降级并阻断缓存写入；细化超时与解码失败的中文提示。

7. **批量导出中断安全性加强**
   - [Transfer.cs](src/PhotoCull/Transfer.cs) 复制原片与写 XMP 先写入同目录 `.part` 临时文件，`Flush(true)` 且长度校验通过后再原子重命名，异常时自动清理临时文件并回滚；目标冲突检查提前到 `CreateDirectory` 之前，避免失败项残留空目录；[Studio.cs](src/PhotoCull/Studio.cs) 禁止导出到当前源目录或其子目录内。

### P2 — 合并后的 UI 与操作逻辑升级（本版不新增 AI 能力）

8. **左侧可展开文件夹树 + 中间按子文件夹分块展示**
   - [Catalog.cs](src/PhotoCull/Catalog.cs) 支持安全的递归子目录扫描（按 `(相对子目录, 文件名主干)` 配对，杜绝跨子目录误配对，跳过隐藏/系统/符号链接目录）；打开顶层无直接照片的目录（如相机卡 `DCIM`）时自动启用子目录扫描，也可手动一键切换「含子目录」。
   - 左侧栏新增可展开文件夹树，多子目录时中间画廊自动按文件夹分块并带折叠标题栏。

9. **双画廊视图（紧凑网格 ↔ 现代瀑布流）**
   - 右上角新增「网格 | 瀑布流」切换（快捷键 `V`），支持 `Ctrl + 滚轮` 调密度；瀑布流采用自左向右最短列排版，缩小列宽时每行始终从左到右铺满。

10. **两阶段选片（保留 / 淘汰）+ 突破 10 类上限 + 导出目录预览**
    - 支持 `P`（保留）、`X`（淘汰）、`U`（清除）与左侧初筛状态筛选，卡片带角标与悬停快捷按钮；
    - 取消 10 个分类硬上限，前 10 类保留 4 套快捷键方案，重命名分类保留撤销历史；导出弹窗提供按分类自动建子文件夹的实时清单预览。

11. **空间连续动效与无遮挡零抽动全屏**
    - 双击进大图与退出返回画廊采用共享元素 FLIP 缩放动效；大图左右箭头对称贴边；右上角支持可折叠悬浮彩色分类栏（超 6 类自动带搜索）；
    - 全屏沉浸模式彻底隐藏上下工具栏（退出后恢复），宿主改用 Win32 `SetWindowPos` + 前端 `.snap-layout` 消除退全屏抽动；
    - 对比模式关闭同步缩放后支持左右独立缩放平移；`1:1` 缩放动态适配滑块上限；支持「切图保持缩放与位置」选项及全尺寸加载后刷新直方图。

---

## 3. 必须持续保护的功能（禁止回归）

- 尼康 Z6 III 等高效率 NEF（HE / HE\*）完整解码（`libraw_he.dll`）
- 滚轮放大自动加载原图、对比模式双侧同步加载高清图及失败重试
- 内嵌预览、配对 JPEG 与原图来源清晰区分
- AI 独立子进程、异常重启恢复、暂停/停止与独立缓存
- 快速分组、技术评分与闭眼检测三项完全独立运行（闭眼不参与技术分）
- 自定义分类与 10 色预设分类色板、旧版选片记录与多分类兼容迁移
- GitHub Release 自动更新校验与自定义下载目录
- 原片只读保护（浏览、标星、归类与 AI 分析绝不改写或删除源目录原片）

---

## 4. 构建与测试命令

在仓库根目录执行（需 PowerShell、.NET 10 SDK、Python 3.12+、MinGW-w64 x64、WebView2 Runtime）：

```powershell
# 1. 文档与模板检查
git diff --check
python -X utf8 scripts/check_project.py

# 2. 构建 Windows MSI 安装包 + 便携版 ZIP（输出至 artifacts/v版本号）
./scripts/build-windows.ps1

# 3. 自动化回归测试（含 WebView2 GUI 交互验证）
./scripts/test-windows.ps1 -WithUI

# 4. 1021 张样本长任务压力测试
./scripts/test-windows.ps1 -Stress
```

可选本地实拍高效率 NEF 验证（切勿提交任何实拍样片或个人路径）：

```powershell
$env:PHOTOCULL_TEST_NEF = "D:\path\to\approved-sample.NEF"
./scripts/test-windows.ps1 -WithUI
```

---

## 5. 待验证项与下一阶段建议

- **待实机验证**：真实多品牌机身（尼康 Z5 II / Z6 III、索尼 ARW、佳能 CR3、富士 RAF）RAW 色彩与白平衡对比、Adobe RGB / Display P3 照片、读卡器热插拔与断连导出回滚、无开发环境纯 Windows 机器离线启动。
- **下一阶段建议（v0.4.4+）**：
  1. 高清看图提供「优先全尺寸内嵌 JPEG（秒开、零色偏），按需/小预览才解 RAW」模式；
  2. 将 `localStorage` 选片记录迁移至本机 SQLite / 本地文件存储，避免长期几万张选片撞满浏览器存储上限；
  3. 读卡器自动发现置顶入口、按机身/镜头/时间段 EXIF 筛选、常用分类模板保存；
  4. 后续再评估本地 AI 增强（眼部自动居中放大、晚会时间轴节目分段、合影人脸头像复核条）。
