# PhotoCull 开发交接文档（HANDOFF）

本文档用于在多人或多编程助手之间交接 PhotoCull Windows 版开发状态。接手前请同时阅读 [AGENTS.md](AGENTS.md)、[README.md](README.md)、[ARCHITECTURE.md](ARCHITECTURE.md)、[ROADMAP.md](ROADMAP.md) 和 [参与指南](CONTRIBUTING.md)。

---

## 1. 版本与分支基线

| 项目 | 当前值 |
| --- | --- |
| 仓库 | `Wzq15/PhotoCull` |
| 目标版本 | `v0.4.4`（稳定性更新） |
| 上一正式基线 | `v0.4.3`（提交 `4822034`） |
| 开发分支 | `fix/windows-044` |
| 桌面框架 | C# / .NET 10 / WPF + WebView2 |
| UI 架构 | **E+C+A 融合工作台**（方案 E 现代暗房瀑布流 + 方案 C 高效连拍网格与顶栏快筛 + 方案 A 可折叠完整参数面板） |
| RAW 解码 | LibRaw 0.22.3（常规）+ 独立编译 `libraw_he.dll`（尼康 HE/HE\*），16-bit 线性原图曝光校准管线 |
| 本地 AI | MobileNetV2（相似分组，Intel NPU + 编译缓存 / DirectML GPU / 自适应 CPU）、YOLOX + BRISQUE + 局部指标（技术评分，DirectML GPU / 自适应 CPU）、YuNet + MediaPipe（闭眼复核，DirectML GPU / 自适应 CPU） |
| 分发格式 | Windows x64 MSI 安装包 + 便携版 ZIP + `SHA256SUMS.txt` |

---

## 2. v0.4.4 稳定性修复记录（Codex 独立验收 7 项 BUG）

本次基于 `v0.4.3`（`4822034`）进行纯稳定性修复，不新增功能、不改动整体 UI 布局，完整保留既有 RAW 解码、NPU/GPU 加速与原片保护机制。

### P0 — 必须优先修复

1. **BUG 01：已淘汰照片仍然参与导出，且未初筛统计可能出现负数**
   - **根因**：[app.js](src/PhotoCull/UI/app.js) 中 `classified(p)` 与 `isKept(p)` 未检查 `p.mark === 'reject'`，照片先归类再标记淘汰后同时落入「已保留」与「已淘汰」，导致 `shots.length - keptN - rejN` 为负数，且默认导出清单（`已保留 / 已分类`、`已分类`）仍包含淘汰片。
   - **修复**：引入 `isRejected(p)`，令 `classified(p)` 与 `isKept(p)` 严格优先排除 `reject` 状态；侧栏分类计数与非淘汰态的分类筛选同步排除淘汰片；导出弹窗在非「仅看已淘汰」模式下默认从全部导出范围排除淘汰照片（`legacy` 同样过滤淘汰片），取消淘汰后仍可无损恢复原有分类。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 01 回归测试，验证归类后再淘汰时 `isKept/classified` 为 `false`、初筛三项统计互斥且非负、默认导出清单不含淘汰片、取消淘汰后分类恢复。

2. **BUG 02：跨目录浏览导致分类记录丢失**
   - **根因**：`Shot.Id` 按文件绝对路径与元信息生成（跨父/子目录唯一），但分类目录列表仅按当前打开的 `folderKey` 单独保存；[app.js](src/PhotoCull/UI/app.js) `case 'add'` 中 `if (!cats.includes(p.cat) && !archive.includes(p.cat)) p.cat = ''` 会在从子目录入口打开已分类照片时清空内存 `p.cat`，随后在子目录改星调用 `change()` 时把空分类写回 `v2:s<id>`，导致返回父目录后分类永久丢失。
   - **修复**：`case 'add'` 不再清空非当前 `folderKey` 列表中的既有分类，而是自动将其纳入当前会话 `cats`（同时保留旧版 `archive` 迁移语义），并通过全局 `v2:catColors` 映射保持同一分类在父/子目录间的配色一致，索引完成后落盘保存。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 02 回归测试，模拟父目录建类并归类+设色标 → 直接打开子目录核验分类与色标并改星 → 返回父目录核验分类、星级与色标全部一致。

3. **BUG 03：不同来源的同名 RAW 和 JPEG 导出到同一目录后错误配对**
   - **根因**：[Transfer.cs](src/PhotoCull/Transfer.cs) 仅检查目标路径是否存在完全同名文件或 `.xmp` 文件，未检查目标目录是否已存在不同扩展名但同主干名（stem）的影像或旁车文件；不同子目录的独立 `same01.dng` 与 `same01.jpg` 导出到同一目录后会被后续扫描误配对或错误共享 `.xmp` 星级。
   - **修复**：在 [Catalog.cs](src/PhotoCull/Catalog.cs) 抽取 `Catalog.IsSupportedFile(ext)` 统一受支持影像与 `.xmp` 扩展名判断；[Transfer.cs](src/PhotoCull/Transfer.cs) 在写入前增加同目录同主干名冲突检测，保留原有配对组在单次 `Transfer.One` 内的完整导出，遇到跨来源同主名碰撞时整组跳过并报明确原因。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 03 回归测试，验证双向导出顺序（先 RAW+XMP 后 JPEG、先无旁车 JPEG 后 RAW+XMP）均拦截冲突，避免误配对与 XMP 污染。

### P1 — 功能修复

4. **BUG 04：跨目录按技术分排序后，Shift 连选与方向键导航错位**
   - **根因**：多子目录画廊在 `layout()` 中按文件夹分块渲染，但 `visible` 数组仍保持跨目录全局排序，导致屏幕显示顺序（按文件夹分块）与内部 `visible` 顺序不一致，`Shift` 连选会误选其他目录照片，方向键也会跨区乱跳。
   - **修复**：在 [app.js](src/PhotoCull/UI/app.js) `filterShots()` 中当非相似组模式且存在多个子目录时，按与 `layout()` 相同的文件夹分块顺序重排 `visible`，并在 `select()` / `navigate()` / `selectAll` 中统一使用 `visiblePool()` 跳过已折叠目录块。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 04 回归测试，构造 `A/a1(96), B/b1(90), A/a2(82), B/b2(74)` 跨目录分数交错场景，验证按分值排序后 `visible` 为 `a1, a2, b1, b2`，`Shift` 连选 `a1→a2` 不误选 `b1`，右键导航从 `a1` 精确到 `a2`。

5. **BUG 05：反向排序下进入相似组出现低分优先及对比前两张左右颠倒**
   - **根因**：[app.js](src/PhotoCull/UI/app.js) 进入相似组仅重置 `groupSortOverride = false`，未屏蔽画廊残留的 `sortDir = -1`，导致 `sortList(visible, 'high')` 反向输出低分在前；同时 `topPair` 未重置 `sortDir = 1` 且依赖 `visible` 顺序挑选左右窗格，导致低分被放进左侧 `pin`。
   - **修复**：进入相似组且未手动覆盖排序时，`filterShots()` 固定按 `compareScore(a, b, false)` 高分到低分排序（`status()` 同步显示真实有效排序与方向）；在组内手动切换方向/排序仍立即生效；`topPair` 重置 `sortDir = 1` 并通过 `view('compare', { pair })` 显式把最高分锁定在左侧 `pin`、次高分放在右侧 `current`。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 05 回归测试，验证画廊 `sortDir = -1` 进入相似组仍高分在前、组内手动反转生效、反转状态下点「对比前两张」最高分仍在左侧。

6. **BUG 06：闭眼强制复查失败后仍复用旧磁盘缓存**
   - **根因**：[AnalysisQueue.cs](src/PhotoCull/AnalysisQueue.cs) 在 `refresh == true` 强制复查闭眼失败时仅记录 `failures`，未删除 `Analysis-v4/eyes-<id>.json` 旧缓存文件，后续非强制复查会直接命中过期磁盘缓存。
   - **修复**：新增 `DeleteCache(path)`，当 `refresh && kind == "eyes"` 发生解码/分析失败或子进程异常退出时同步删除对应磁盘缓存文件（用户主动取消时不误删未处理项）。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 06 回归测试，验证首次闭眼检测落盘缓存 → 破坏文件后强制复查失败 → 再次常规检查不再命中旧缓存（`reused == 0, skipped == 1`）。

7. **BUG 07：批量删除分类后执行撤销恢复无效分类**
   - **根因**：[app.js](src/PhotoCull/UI/app.js) 的 `commitBatchCategories()` 仅清理了 `shots` 与 `tag`，未同步更新/清理 `undo` 历史栈，也未处理仅大小写变化的分类名重映射，导致撤销后恢复已删除的无效分类引用。
   - **修复**：`commitBatchCategories()` 同步构建大小写重命名映射并清洗 `shots`、`tag` 与全部 `undo` 条目；同时在 `case 'undo'` 内增加针对 `cats ∪ archive` 的防御校验，确保撤销绝不恢复无效分类。
   - **验证**：[Checks.cs](tests/Checks.cs) 新增 BUG 07 回归测试，验证归入「待删类」→ 改归「保留类」→ 批量删除「待删类」→ 执行 `undo` 后 `cat` 清空且不会恢复已删分类。

### v0.4.4 实测汇总

- `node --check src/PhotoCull/UI/app.js`、`git diff --check`、`python -X utf8 scripts/check_project.py`：全部通过。
- `./scripts/build-windows.ps1`：0 警告、0 错误产出 `PhotoCull-0.4.4-Windows-x64-Setup.msi` 与 `PhotoCull-0.4.4-Windows-x64-Portable.zip`。
- `./scripts/test-windows.ps1 -WithUI`（启用 Codex 公开样片集 8 张多品牌 RAW + 尼康 Z6 III NEF）：**234 / 234 项全部 PASS**（涵盖全部 7 项 BUG 回归测试、8 品牌 RAW 曝光校准 `-0.12 ~ +0.31 EV` 及 Z6 III 6064×4040 HE 单图/对比/评分）。
- Codex 公开样片测试集 `PhotoCull-TestKit-043/Run.ps1`（26 张真实样片）：**全部通过**——快速分组 1,510 ms（Intel NPU，0 跳过/0 重试）、技术评分 35,584 ms（DirectML，26/26）、闭眼检查 3,796 ms（DirectML，26/26）、26 份复制导出与 4 星 XMP 校验通过、26 个源文件 SHA-256 全部未变。

---

## 2.1 v0.4.3 已完成改动与根因记录（历史基线）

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

### P0 — 高清 RAW 原图曝光被压暗 / 偏色修复

4. **高清原图压曝光根因与 16-bit 线性曝光校准修复（[Pictures.cs](src/PhotoCull/Pictures.cs)）**
   - **两层根因**：
     1. 早期 `v0.4.2` 未配置 LibRaw 参数导致白平衡缺失、色偏；初次加 `ConfigureColor()` 时同时启用了 `libraw_set_highlight(2)`（Blend 模式）与 `libraw_set_no_auto_bright(1)` + 默认 `bright = 1.0`。
     2. 在 `LibRaw::scale_colors()` 源码中，当 `highlight != 0` 时会跳过 `dmax = dmin`，改为把全部通道线性值除以白平衡最大通道增益 `dmax`（通常红/蓝增益为 `2.0–2.8`），直接压低全图线性亮度 **1.0–1.5 EV**；同时关闭了 `no_auto_bright` 且没有相机中间调曲线（Picture Control / DRO / Active D-Lighting），叠加 RAW 传感器自带的 1–1.5 EV 高光余量，导致高清原图实测比相机预览暗 **-1.64 ~ -3.02 EV**。
   - **最终方案**：
     1. 对 `libraw.dll` 与 `libraw_he.dll` 统一设置：机内白平衡 `user_mul = cam_mul`、`output_color = 1`（sRGB）、**`highlight = 0`**（恢复按 `dmin` 归一化，消除 `1/dmax` 压暗）、**`output_bps = 16` + 线性 Gamma `(1.0, 1.0)`**（保留完整 14/16-bit 传感器精度，提亮无 8-bit 暗部色带）。
     2. 展开全尺寸 RAW 前，快速抽样机内嵌 JPEG 预览的线性亮度中位数 `P50` 与 75 分位 `P75`（约 3–8 ms），再以 `96×96` 网格采样 16-bit 线性原图（`< 0.5 ms`），计算加权曝光增益 `gain = exp(0.55 ln(t50/r50) + 0.45 ln(t75/r75))`（安全限幅 `[0.65, 8.0]`）；若文件不含 JPEG 内嵌预览（如 Canon HDR PQ `.CR3` 仅内嵌 HEIF 缩略图或合成 DNG），自动回退至 98.5 分位高光锚定（黑屏/近黑帧保持 `gain = 1.0` 不放大噪点）。
     3. 构建 65,536 项 16-bit → 8-bit 单调查找表：线性乘增益后在 `0.72` 以上施加连续平滑的 Reinhard 高光肩部滚降，再编码为标准 sRGB，实现跨品牌 **±0.03 ~ ±0.23 EV** 曝光一致、0% 高光硬切与零色偏。
     4. 非 sRGB 普通图/预览在重编码前通过 `ColorConvertedBitmap` 转 sRGB；配对 JPEG 直接原字节透传免二次压缩；系统 RAW Codec 回退路径增加已旋转检测，避免竖拍二次旋转。

### P1 — 性能、并发与导出安全

5. **过期解码取消与内存及时释放**
   - [Studio.cs](src/PhotoCull/Studio.cs) 新增独立 `viewScope` 取消令牌与 `cancelView` 消息：快速翻页或退出大图时立即取消过期的高清解码请求，避免占满 `Large` 并发槽；
   - [Pictures.cs](src/PhotoCull/Pictures.cs) 调小 `Pictures.Limit` 时立即裁剪内存缓存，切换目录调用 `ClearRecent()`，解码出的 `BitmapSource` 全部 `Freeze()`，单张超上限时跳过缓存不误淘汰已有项。

6. **方案 A 本地 AI 硬件加速升级与子进程异常隔离**
   - [Embedding.cs](src/PhotoCull/Embedding.cs)、[FineScoring.cs](src/PhotoCull/FineScoring.cs)、[EyeCheck.cs](src/PhotoCull/EyeCheck.cs)、[AnalysisQueue.cs](src/PhotoCull/AnalysisQueue.cs)：
     - 默认计算设备改为 `auto`（自动）：**相似分组（MobileNetV2）** 按 `Intel NPU → DirectML GPU → CPU` 自动择优，并为 OpenVINO Intel NPU 开启本地编译缓存（`%LocalAppData%\PhotoCull\NpuCache`，随「清理分析缓存」同步清空），避免每次重启子进程重复编译；
     - **技术评分（YOLOX）** 与 **闭眼复核（YuNet + FaceMesh）** 同步开放 DirectML GPU 加速（沿用设置中的设备，初始化或推理异常时静默单张回退 CPU，绝不闪退）；
     - CPU 推理线程从写死 `2` 改为按核心数温和自适应 `Analysis.CpuThreads = Math.Clamp(ProcessorCount / 2, 2, 6)`，兼顾多核提速与前台看图流畅度；
     - [Analysis.cs](src/PhotoCull/Analysis.cs) 分组滑窗按子目录边界隔离，避免不同文件夹首尾照片被跨目录误合并；
     - `AnalysisQueue.cs` 将子进程异常回退隔离到单张失败照片（连续 3 次以上进程恢复才整批降级，连续 4 张照片失败才中止），细化中文报错提示。

7. **批量导出中断安全性加强**
   - [Transfer.cs](src/PhotoCull/Transfer.cs) 复制原片与写 XMP 先写入同目录 `.part` 临时文件，`Flush(true)` 且长度校验通过后再原子重命名，异常时自动清理临时文件并回滚；目标冲突检查提前到 `CreateDirectory` 之前，避免失败项残留空目录；[Studio.cs](src/PhotoCull/Studio.cs) 禁止导出到当前源目录或其子目录内。

---

## 3. 新版 UI 架构与完整交互逻辑（E+C+A 融合工作台）

`v0.4.3` 已用 **E+C+A 融合版 UI 与交互逻辑** 完整覆盖原有 [UI/index.html](src/PhotoCull/UI/index.html)、[UI/theme.css](src/PhotoCull/UI/theme.css)、[UI/workspace.css](src/PhotoCull/UI/workspace.css)、[UI/app.js](src/PhotoCull/UI/app.js)，保持中性灰专业暗房与日间浅色双主题（无渐变装饰、无 AI 模板风），**本版本不新增 AI 模型或审美评分**。

### 3.1 整体布局框架
- **极简顶部菜单栏（32 px）**：品牌回到画廊按钮 + `文件 / 编辑 / 查看 / 照片 / 分析 / 工具 / 帮助` 下拉菜单 + 右侧后台 AI 进度条与暂停/停止按钮。
- **情境工具栏（42 px）**：
  - 左侧：左栏折叠按钮、目录切换按钮、照片总数；仅当**左侧栏折叠**时自动浮现 **方案 C 内联快捷筛选胶囊**（`全部分类 ⌄`、`星级不限 ⌄`、`评分不限 ⌄`），避免与左栏重复堆叠。
  - 中间：画廊模式下保持简洁居中的 `画廊` 标题；大图/对比/多图筛选模式下切换为返回画廊按钮与当前照片序号/对比对信息。
  - 右侧：`瀑布流 | 高效网格` 分段切换（快捷键 `V`）、相似分组按钮、排序下拉、撤销、日夜主题切换（`T`）、右栏折叠、设置齿轮（`Ctrl+,`）、高对比度 `导出` 主按钮。
- **统一底部栏（38 px）**：合并原两层底栏以释放约 50 px 纵向看图面积，中央操作采用紧凑分段胶囊组（`✓ 保留 | ✕ 淘汰` 胶囊、`★★★★★` 评级胶囊、分类按钮、缩放胶囊）；提示 Toast 位于底栏上方（`bottom: 50px`），不与顶栏或对比操作条重叠。
- **现代排序与组合筛选栏**：
  - 顶栏排序支持**按名称、按拍摄时间、按分值（高→低 / 低→高）、按星级、按文件体积**，并配备独立**正序 / 倒序切换按钮**（`sortDir`），所有排序在相似组内同样尊重用户显式选择。
  - 重制可折叠顶部组合筛选栏（快捷键 `\` 或底栏「筛选」按钮，带激活筛选数量蓝色角标）：一站式组合筛选 **初筛状态（全部/保留/淘汰/未筛）**、**文件格式（全部/RAW/JPG及其他/RAW+JPG）**、**矢量星级交互筛选（1–5 星及以上 / 未标星）**、**彩色分类**、**AI 技术分值段**，右侧实时展示命中张数与高亮重置按钮。
- **对称双向共享元素动效与全链路操作微反馈**：
  - 双击缩略图 / 按 `Enter` / 点击预览打开大图时，通过独立 GPU 合成层 `.hero-fly` 从原卡片精确坐标平滑飞跃放大至大图居中位置（无黑屏闪烁、不受 `transform` 覆盖、自动适配横竖构图），退出大图时对称缩回原卡片位置，实现“从哪来、到哪去”。
  - 全界面操作均配即时微反馈：保留/淘汰/评星/归类/撤销/视图切换/排序/对比交换与提升均触发轻磨砂中央微反馈胶囊（`.action-hud`），卡片触发色彩脉冲环、星标触发弹跳微动效、对比窗格闪框提示、弹窗与设置中心平滑缩放入场、切换设置页签与展开目录树平滑淡入。
- **统一磨砂玻璃二级菜单与下拉体系（`.ctx`）**：全面消除 Windows 原生 `<select>` 弹出框（顶栏排序与导出范围选择器均改用自定义触发按钮 + 统一浮层下拉，并保留隐藏 `<select>` DOM 同步兼容自动化脚本）；顶部 7 组菜单栏、排序下拉、内联/筛选条快筛（分类/星级/分值）、底栏分类弹窗、照片右键菜单与导出范围下拉全部共用统一的毛玻璃圆角卡片、左侧单线图标/分类色点、右侧快捷键/数量/蓝钩选中态、分组分隔线、触发器高亮与箭头旋转反馈。
- **统一矢量图标体系（Lucide 1.75 px 单线风格）**：全面移除旧版文本符号（`✓`/`✕`/`★`/`⌄`/`›`/`‹`/`＋`/`−`/`···`/`📁`/`▱`/`↑`/`⇄`），改用统一 `24×24` 矢量 SVG 图标（旗标保留/淘汰、矢量实心/描边星级、折叠/目录树/翻页箭头、左右栏分组标题图标、设置中心导航图标、对比同步锁链与交换图标、底栏密度大小网格图标、导出目录树图标），高分屏缩放无毛刺。
- **右侧专业参数面板（方案 A + 方案 E 技术质量）**：圆角预览框、带 25%/50%/75% 曝光分区参考线的 RGB 直方图 + 4 格 EXIF 胶囊条、拍摄参数、带语义色彩进度条的技术质量面板、闭眼检查、文件信息与星级来源；左侧栏首次启动默认折叠低频子面板，保持清爽呼吸感。

### 3.2 四大核心视图与浏览交互
1. **现代瀑布流画廊（方案 E，默认首屏）**：
   - 采用**虚拟化自左向右最短列 JS 瀑布流排版**（支持数千张照片流畅滚动；调小列宽或筛选剩余少量照片时，首行始终从左向右铺满整行，不会出现 CSS `column-count` 导致的右侧留白）。
   - 未选中卡片隐藏文字杂讯、突出照片本身；选中或悬停时在底部平滑浮现半透明深色信息条（分类色点、文件名、星级、技术分）与右上角悬停快选按钮（`✓` / `✕`）。
   - 支持单击选中（`Ctrl` 多选、`Shift` 连选）、`Ctrl + 滚轮` 调密度、双击触发 **共享元素 FLIP 缩放动效** 进大图（从卡片原位放大至主画布，退出大图时反向缩回原卡片位置）。
2. **高效连拍网格（方案 C，快捷键 `V` 一键切换）**：
   - 统一 3:2 紧凑网格 + 暖琥珀色选中框（`#e5a93c`），每张卡片底部直接展示文件名、星级、技术分以及第二行 EXIF 参数（`快门 · 光圈 · ISO · 焦段`），适合飞鸟、体育与晚会连拍速览。
3. **大图查看器（Loupe）**：
   - **视口全画幅放大**：滚轮直接以鼠标光标为锚点平滑缩放（`100%–1600%`，动态适配 `1:1` 滑块上限），左键拖拽平移，放大后自动加载全尺寸校准原图并刷新直方图；右下角自动出现可点击/拖动的**鸟瞰导航小窗（Mini-Map）**。
   - **BandiView 风格左上角透明参数浮层（`I`）**：直接叠加拍摄参数、缩放倍率与实时 RGB 直方图。
   - **对称贴边翻页箭头（`‹` / `›`）** + 切图方向微移反馈 + 可选「切图保持缩放与位置」（连拍查对焦利器）。
   - **右侧可折叠悬浮彩色分类栏（`K`）**：置顶于右箭头上方避免遮挡，直接点选归类；分类超过 6 个时自动出现搜索框。
4. **并排对比（Compare，`C`）与多图平铺筛选（Survey，`N`）**：
   - 对比模式顶部独立操作条（`退出对比`、`↑ 候选设为选定`、`⇄ 交换`、`‹ 上一候选 / 下一候选 ›`、`同步缩放：开/关`），不遮挡画面；支持两侧同步加载高清原图、失败单独重试以及关闭同步后左右独立缩放平移。
   - 多图平铺筛选（`N`）：选中多张候选或同相似组照片同屏排开，逐张点击右上角 `✕` 淘汰移出，直至锁定最终胜出照片。

### 3.3 文件夹树、两阶段选片与不限数量分类工作流
- **左侧可展开文件夹树 + 中间按文件夹分块**：
  - [Catalog.cs](src/PhotoCull/Catalog.cs) 递归扫描以 `(相对子目录, 文件名主干)` 配对 RAW+JPEG，隔离跨目录同名文件；打开类似相机卡 `DCIM`（顶层无直接照片）的目录时自动开启子目录扫描，也可手动点击「含子目录」切换。
  - 左栏显示带缩进与竖向引导线的可展开文件夹树与递归计数；多子目录时，中间画廊自动按子文件夹分块显示带折叠按钮与「仅看此目录」的标题栏。
- **目录级相似性检查与分析范围控制**：
  - 在左侧文件夹树点选某个子文件夹后，左栏「快速分组」与顶栏「相似分组」**默认仅检查当前选中的目录**，并直接标出目录张数；顶部「分析」菜单同时提供「当前目录 / 全部 / 所选」三种范围（支持相似分组、技术评分与闭眼检查），避免每次都全盘扫描全体照片。
- **两阶段选片 + 不限数量彩色分类 + 自动建子文件夹导出**：
  - 第一阶段初筛：`P` 标记保留、`X` 标记淘汰（画廊弱化显示）、`U` 清除标记，左栏「初筛状态」一键切换 `全部 / 已保留 / 已淘汰 / 未初筛`。
  - 第二阶段分类：彻底取消 10 类硬上限，支持 `+` 单个新建（10 色预设单选色板）与 `批量` 多行批量编辑分类目录；归入分类时自动视为已保留；前 10 个分类支持 4 套防冲突快捷键方案（`1–0` / `Alt+数字` / `Ctrl+数字` / `F1–F10`，移除旧版数字键标星冲突）；重命名分类同步更新撤销栈。
  - 导出弹窗支持范围选择（`已保留 / 已分类`、`已分类`、`当前选中`、`当前筛选结果`、`旧版入选记录`）与**自动生成子文件夹的实时目录清单预览**。

### 3.4 沉浸模式与现代设置中心
- **零遮挡零抽动沉浸全屏（`F` 或右下角全屏键）**：进入全屏彻底隐藏菜单栏、工具栏、侧栏、底栏与胶片条，仅右下角保留淡隐「退出全屏」胶囊；退出时通过 Win32 `GetMonitorInfo` + 单次 `SetWindowPos` 配合 CSS `.snap-layout` 瞬间复位，无抖动。
- **Lightroom 风格专注快捷键**：`Tab` 折叠左右栏、`Shift+Tab` 隐藏全部面板、`L` 三段关灯模式（正常 → 柔暗 → 纯黑）。
- **现代两栏设置中心（`Ctrl+,`）**：左侧分组导航 + 实时关键词搜索，右侧整合通用与外观、浏览与选片、本地辅助分析、导出与原片保护、性能与缓存、软件更新、快捷键自定义录制（每项均配简明说明）。

---

## 4. 跨品牌开源 CC0 RAW 测试集与实测验证

为系统验证高清 RAW 解码色彩、白平衡与曝光校准效果，使用开源 CC0 1.0 公共领域多品牌样片集（来源：`tellodaniel/revelraw-sample-raw-files` / `raw.pixls.us`，仅存放于开发者本机临时目录，**严禁提交至 Git 仓库**）进行了跨 7 大品牌、10 种格式的自动化与视觉实测：

| 品牌 / 机型 | 格式 / 解码路径 | 内嵌预览尺寸 | 全尺寸 RAW | 修复前曝光偏差 (`v0.4.3` 初版) | LibRaw 自动提亮偏差 | **16-bit 线性校准后偏差** | 高光裁剪率 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Nikon Z6 III | `.NEF` (`libraw.dll`) | 6048×4032 | 6064×4040 | -1.67 EV | +0.29 EV | **+0.23 EV** | 0.0% |
| Nikon Z8 (HE) | `.NEF` (`libraw_he.dll`) | 8256×5504 | 8280×5520 | -1.89 EV | -0.90 EV | **+0.05 EV** | 0.0% |
| Nikon Z8 (HE\*) | `.NEF` (`libraw_he.dll`) | 8256×5504 | 8280×5520 | -1.82 EV | -0.90 EV | **+0.03 EV** | 0.0% |
| Canon 5D Mark IV | `.CR2` (`libraw.dll`) | 6720×4480 | 6744×4502 | -3.02 EV | -0.79 EV | **-0.10 EV** | 0.0% |
| Canon EOS R8 | `.CR3` (`libraw.dll`, HEIF 预览回退) | 无 JPEG（HEIF） | 6022×4024 | 严重压暗 | 正常 | **自动高光锚定正常** | 0.0% |
| Sony a7 III | `.ARW` (`libraw.dll`) | 1616×1080 | 6024×4024 | -2.47 EV | -1.31 EV | **-0.03 EV** | 0.1% |
| Fujifilm X-T4 | `.RAF` (`libraw.dll`, X-Trans) | 4416×2944 | 6246×4170 | -1.64 EV | +0.41 EV | **+0.11 EV** | 0.0% |
| Panasonic G9 | `.RW2` (`libraw.dll`) | 1920×1440 | 5208×3904 | -2.74 EV | +0.06 EV | **-0.05 EV** | 0.0% |
| OM System OM-1 | `.ORF` (`libraw.dll`) | 3200×2400 | 5220×3912 | -2.69 EV | -1.41 EV | **-0.08 EV** | 1.6% |
| DJI Mavic 3 Pro | `.DNG` (`libraw.dll`) | 960×720 | 4032×3024 | -2.87 EV | -1.23 EV | **-0.50 EV** | 0.0% |

> **说明**：[Checks.cs](tests/Checks.cs) 已新增可选环境变量 `PHOTOCULL_TEST_RAW_DIR`：指向本机多品牌 RAW 目录后，会自动递归扫描、读取 EXIF、解码全尺寸 RAW 并断言全图亮度与机内预览偏差 `|ΔEV| ≤ 0.65 EV`（无 JPEG 预览时校验回退亮度不塌陷）。

---

## 5. 必须持续保护的功能（禁止回归）

- 尼康 Z6 III / Z8 等高效率 NEF（HE / HE\*）完整解码（`libraw_he.dll`）与 16-bit 曝光校准
- 滚轮放大自动加载原图、对比模式双侧同步加载高清图及失败重试
- 内嵌预览、配对 JPEG 与原图来源清晰区分
- AI 独立子进程、异常重启恢复、暂停/停止与独立缓存
- 快速分组、技术评分与闭眼检测三项完全独立运行（闭眼不参与技术分）
- 自定义分类与 10 色预设分类色板、旧版选片记录与多分类兼容迁移
- GitHub Release 自动更新校验与自定义下载目录
- 原片只读保护（浏览、标星、归类与 AI 分析绝不改写或删除源目录原片）

---

## 6. 构建与测试命令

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

可选本机多品牌 RAW / 高效率 NEF 实测（切勿提交任何实拍样片或个人路径）：

```powershell
$env:PHOTOCULL_TEST_RAW_DIR = "D:\path\to\local-cc0-raw-samples"
$env:PHOTOCULL_TEST_NEF = "D:\path\to\Nikon-Z8-HE.NEF"
./scripts/test-windows.ps1 -WithUI
```

---

## 7. 待验证项与下一阶段建议

- **待实机验证**：Adobe RGB / Display P3 宽色域实拍照片、读卡器热插拔与断连导出回滚、无开发环境纯 Windows 机器离线启动。
- **下一阶段建议（v0.4.4+）**：
  1. 高清看图提供「优先全尺寸内嵌 JPEG（秒开、零色偏），按需或小预览时再解 RAW」可选策略；
  2. 将 `localStorage` 选片记录迁移至本机 SQLite / 本地文件存储，避免长期数万张选片触及 WebView2 存储配额；
  3. 读卡器自动发现置顶入口、按机身/镜头/时间段 EXIF 筛选、常用分类模板保存；
  4. 后续再评估本地 AI 增强（眼部自动居中放大、活动时间轴智能分段、合影人脸头像复核条）。
