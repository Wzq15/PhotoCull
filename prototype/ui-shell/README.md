# PhotoCull UI 空壳原型（Windows `.exe`）

这是一个独立的界面与按键交互空壳原型，沿用 `Wzq15/PhotoCull` 主工程的 **C# / .NET 10 + WPF + Microsoft Edge WebView2** 技术路线，不包含真实 RAW 解码、磁盘读写或本地 AI 模型推理，用于快速验证以下 5 个 UI 优化方向的手感与布局：

1. **中性深色暗房 / 日间浅色与单一画廊入口**：双击照片在画廊与大图间双向切换，右键进入并排对比，右下角进入沉浸全屏，左右栏可折叠。
2. **眼不离图的高频底栏与即时微反馈**：底部操作栏直接归入自定义分类目录（无需重复的保留/待定/淘汰按键），集成星级、缩放滑块与“自动下一张”，操作时提供角落徽章与按钮高亮反馈。
3. **多来源状态清晰层级**：每个分类自带代表色；展示 `RAW+JPG` / 多 RAW 歧义标识、区分机内原星 / XMP 旁车 / 本地评级并提示评分冲突。
4. **并排对比与非侵入式 AI 开关**：锁定主图与候选图同步缩放平移、大图悬浮分类栏；本地 AI 默认关闭，开启后演示人脸框与疑似闭眼复核框。
5. **进度感与安全导出确认**：按已分类/未分类/机内标星/评分冲突实时计数过滤条、双栏设置中心（含 4 套防冲突分类快捷键方案）以及“默认复制 / 移动需二次确认”的模拟导出弹窗。

## 本地重新打包命令

在 Windows 或已安装 .NET 10 SDK 的环境下执行：

```powershell
dotnet publish prototype/ui-shell/PhotoCull.UiShell.csproj `
  -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true `
  -p:EnableCompressionInSingleFile=true `
  -p:DebugType=None -p:DebugSymbols=false `
  -o artifacts/ui-shell
```

运行环境要求：Windows 10 / 11 x64 且系统已安装 Microsoft Edge WebView2 运行时（Windows 11 默认自带）。
