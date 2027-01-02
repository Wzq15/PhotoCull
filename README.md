# PhotoCull · RAW 选片工具

我想做个能直接从存储卡上选片的小工具。

一场活动拍下来，卡里可能有上千张照片。回到电脑前，我想先看看在相机里打过星的那几张，再翻翻前后的连拍，有时前一张的表情反而更好。等挑完了，再把准备修的 RAW 拷到硬盘上。

## Windows 维护分支

这里维护 [0.2.1](https://github.com/Wzq15/PhotoCull/releases/tag/v0.2.1) 的代码。下方安装包对应原发布版本，不含此后提交的维护修复。新版功能与下载请看 [主线说明](https://github.com/Wzq15/PhotoCull/blob/main/README.md)。

**[下载安装包 · Windows x64](https://github.com/Wzq15/PhotoCull/releases/download/v0.2.1/PhotoCull-0.2.1-Windows-x64-Setup.msi)**　|　[便携版 ZIP](https://github.com/Wzq15/PhotoCull/releases/download/v0.2.1/PhotoCull-0.2.1-Windows-x64-Portable.zip)　|　[所有版本和更新说明](https://github.com/Wzq15/PhotoCull/releases)

不同版本共用本机选片记录，切换版本前请先退出原程序。首次试用建议使用照片副本。

- **安装版**　双击下载的 MSI，安装后在开始菜单搜索 `PhotoCull`。默认安装到 `%LOCALAPPDATA%\Programs\PhotoCull`。升级时运行新版安装包。从 Windows 的「设置 → 应用 → 已安装的应用」卸载时会保留选片记录。
- **便携版**　解压 ZIP，打开 `PhotoCull` 文件夹，双击 `PhotoCull.exe`。升级时解压到新目录。
- **运行环境**　自带 .NET、RAW 解码器和 AI 模型。界面依赖 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)，原生组件需要 [Visual C++ v14 x64 运行库](https://aka.ms/vc14/vc_redist.x64.exe)。若系统缺少组件，请从微软安装。

本版未进行代码签名。请从本仓库的 [Release 页面](https://github.com/Wzq15/PhotoCull/releases/tag/v0.2.1) 下载，可用 PowerShell 的 `Get-FileHash` 对照同页的 `SHA256SUMS.txt`。

## 从画廊开始

打开照片文件夹，画廊按横竖画幅排列缩略图。同名 RAW 和 JPEG 配成一组。单击看参数，双击打开大图，右键可以并排对比。右下角进入全屏。放大时会先保留正在看的预览，等高清图解码成功后再切换。如果提示只能放大预览，请留意原始细节可能还没显示出来。

本分支源码从 [0.4.2 主线](https://github.com/Wzq15/PhotoCull/tree/21d58aa) 移植了三项操作，需自行构建后使用。

- 在左侧「精确星级」点击「3 星」只看三星照片，再点一次取消。「未标星」包括没有评分和明确为零星的照片。切换星级来源或选择「几星以上」会退出精确筛选。
- 并排对比时点「交换」可互换左右照片。右侧是当前候选，之后的改星和分类会作用于它。
- 右侧预览下方显示像素尺寸和文件大小。配对照片显示 RAW 与 JPEG 的合计大小。

## 分类与颜色

在左侧新建 1 到 10 个分类。选中一张或多张照片，点分类旁的加号归类，点分类名称只查看这一类。也可以直接用底部的分类按钮。每张照片可以有一个分类、一个颜色标记和一个星级。底部色块用于打标，左侧色块用于筛选，色板可自定义。

导出前确认范围。可以复制已分类照片、手动选中的照片或当前筛选结果，默认按分类建立子文件夹。勾选写入 XMP 后，本地改星会写进目标目录的旁车文件。已有同名文件时整组跳过。移动仅限同盘，会把原片移出源目录。

从 0.1 升级时保留旧记录。超过十类的原有归属仍可随照片导出，旧版手动保留的照片可通过导出范围中的「旧版入选记录」找回。

## 试试本地 AI

打开文件夹后，在左侧「AI 相似分组」点「开始分析」。按文件名相邻的相似画面会分在一起。点组名复看，或选两张右键对比。「清晰候选」按缩略图的边缘强度选出，纹理复杂的背景和噪点也可能让它得高分。判断对焦时请放大确认。

分析使用内置 MobileNetV2 和本机 CPU，照片不上传。可以随时停止，也可以在设置里关掉。AI 不会改分类、颜色、星级或原片。

## 试用范围

- 每次打开一个目录，不递归扫描。普通图片支持 JPEG、PNG、TIFF、BMP 和 WebP。RAW 使用 LibRaw，配对时优先用 JPEG 快速预览。机内评级和预览方向会受机型影响。
- 程序在本机 `%LOCALAPPDATA%\PhotoCull` 下保存缩略图、设置和选片记录。重新打开原目录可以继续选。改名、移动或替换原片可能导致记录无法匹配。便携包不包含个人记录。
- 已用合成照片验证主流程。尚未逐机型验证真实 RAW、读卡器断连、第三方后期软件重读和无开发环境的电脑。[完整功能与待验证项](./照片筛选器功能清单.md)

## 后续计划

接下来用真实连拍检查分组，再考虑拍摄间隔、失焦和闭眼提示，以及可选的 GPU 和 NPU 加速。

Windows 版稳定后，再考虑 Android 和原生鸿蒙版。

## 一起做 PhotoCull

你平时选片最费时间的是哪一步？欢迎[开个 Issue](https://github.com/Wzq15/PhotoCull/issues/new/choose) 聊聊。如果涉及 RAW 兼容性，写明相机型号和压缩模式就很有帮助，请别上传私人照片或客户原片。

想一起做的话，先看[主线路线图](https://github.com/Wzq15/PhotoCull/blob/main/ROADMAP.md)和[开放任务](https://github.com/Wzq15/PhotoCull/issues?q=is%3Aissue+is%3Aopen)。[参与指南](CONTRIBUTING.md)介绍了分工、验证和提交修改的流程。

[架构草案](ARCHITECTURE.md) · [选片验收样例](tests/选片验收.md) · [AI 协作约定](AGENTS.md)
