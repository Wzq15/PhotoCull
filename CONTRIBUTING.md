# 参与 PhotoCull

刚来可以先看看[路线图里的三件小事](ROADMAP.md)和[一组验收样例](tests/选片验收.md)。现在就能做的事包括补充拍摄场景、设计测试、讨论接口和改进文档。预览版安装包可从 [Release](https://github.com/Wzq15/PhotoCull/releases) 下载。

## 用相机的人怎么参与

[写下你的选片习惯或问题](https://github.com/Wzq15/PhotoCull/issues/new/choose)。例如“我用两张卡分别存 RAW 和 JPEG，只有 JPEG 带星，如何在电脑上按星级找到对应的 RAW？”涉及兼容性时，附上机型、格式和压缩模式。可以只用虚构文件名说明情况，公开讨论里请勿贴私人照片、定位信息或客户资料。

## 认领一件事

1. 搜索[已有 Issue](https://github.com/Wzq15/PhotoCull/issues)。已有任务就留言说明你想做哪一部分，没有就用“开发或测试任务”模板写下范围和验收办法。
2. 一项任务用一个分支。多人或多个助手同时修改时，使用不同目录。若会动同一个接口，先约定输入、输出和错误处理。
3. 在分支上完成修改并运行检查。提交 Pull Request，说明关联的 Issue、验证结果和还没测的部分。维护者复查后再合并。

## 让反重力里的 Gemini 参与

**只读了解项目**　打开 Antigravity，新建或选择一个项目，把含有 `README.md` 和 `AGENTS.md` 的仓库根目录添加为本地 Git 工作区。在这个项目内新建会话，选择 Gemini。已安装反重力 CLI 的用户也可以在仓库根目录执行 `agy --mode plan`。

还没有本地副本时，可先执行以下命令。只读查看公开仓库无需提供写权限。

```powershell
git clone https://github.com/Wzq15/PhotoCull.git
Set-Location PhotoCull
```

第一次可以用下面这段话。

> 先读 AGENTS.md、README.md、ROADMAP.md 和 ARCHITECTURE.md。只读检查当前分支和已有文件，说说项目已经做到了哪一步。对照功能清单第 05、06 项检查测试样例，指出还没覆盖的情况。先不要改文件或提交。

**实际修改**　已有其他人在主目录工作时，可在反重力选择 New worktree，或从主仓库根目录用下面的命令创建一个独立目录。二选一即可。已经准备好独立目录时直接打开它。

```powershell
git fetch origin
git worktree add --no-track -b docs/rating-cases ../PhotoCull-Gemini origin/main
```

把新目录作为本地 Git 工作区打开，在其中新建可编辑的会话。下面是一项可以独立完成的修改。

> 先读 AGENTS.md 并核对当前分支。只修改 tests/选片验收.md，补一例同一文件夹里有 IMG_01.CR3、IMG_01.DNG 和 IMG_01.JPG 的情况。写出输入、操作和预期，避免静默配错。运行检查并展示差异。暂不提交或推送。

仓库根目录的 [AGENTS.md](AGENTS.md) 是助手共用的工作约定。它不会让助手自动接单或获得 GitHub 权限，也不包含其他会话里的聊天记录。交接时在 Issue 或 PR 中写清分支名、提交号、改动和未完成的测试。参见反重力的[项目与工作区说明](https://antigravity.google/docs/projects/)和[规则说明](https://antigravity.google/docs/rules/)。

## 本地检查

在仓库根目录使用 Python 3.11 或更新版本。首次使用时先在自己的 Python 环境中安装 PyYAML。

```powershell
python -m pip install PyYAML==6.0.3
python scripts/check_project.py
git diff --check
git status --short --branch
```

当前检查覆盖本地文档链接、功能编号、协作模板和工作流配置。它不会打开照片或验证 RAW 解码。提交前请另外看一遍新文件，确认没有带入个人路径、凭据或样片。

## 交给维护者复查

仓库维护者和有写权限的贡献者可以推送自己的任务分支。其他贡献者先在 GitHub 上 Fork 项目，从自己的仓库创建分支，再向 `Wzq15/PhotoCull` 的 `main` 提交 PR。任何人都可以只提交建议，无需提供 GitHub 令牌给助手。

以下示例适用于已核对修改、拥有目标仓库写权限的情况。在任务目录执行，将路径和分支换成自己的。

```powershell
git add -- "tests/选片验收.md"
git diff --cached --check
git diff --cached
git commit -m "补充同名 RAW 文件的配对测试"
git push -u origin docs/rating-cases
```

到 [Pull Requests](https://github.com/Wzq15/PhotoCull/pulls) 创建 PR。合并后，其他工作目录在开始下一项任务前更新基线。已经有未提交工作的目录请先保留改动。

## 自动检查

向 `main` 推送、提交 PR 或手动启动 [GitHub Actions](https://github.com/Wzq15/PhotoCull/actions/workflows/checks.yml) 时，Windows 作业检查文档、打包应用、运行文件读写测试。成功后上传可解压的构建产物。工作流没有发布权限。

在 Windows x64 上使用 PowerShell 7、.NET 10 SDK、Python 3.12 和 WebView2 Runtime。首次构建会下载 NuGet 依赖和校验过的 LibRaw 发行包。请在仓库根目录运行以下命令。

```powershell
python -m pip install PyYAML==6.0.3 numpy==2.4.6 tifffile==2026.5.15 Pillow==12.2.0
python -X utf8 scripts/check_project.py
./scripts/build-windows.ps1
./scripts/test-windows.ps1 -WithUI
```

构建 0.4.2 还需要 x64 MinGW-w64（本地使用 GCC 14.2），请确保 g++ 和 mingw32-make 在 PATH 中。构建脚本从固定提交下载并校验 LibRaw 源码，编译尼康高效率解码组件。若本机有获准使用的 Z6 III 高效率 NEF 样片，可将环境变量 `PHOTOCULL_TEST_NEF` 设为其绝对路径，带 `-WithUI` 运行测试。该用例只读样片，不截取样片画面。不要将样片、缓存或个人路径提交到仓库。

构建脚本自动下载经校验的模型文件和固定版本的 WiX 工具及 UI 扩展。安装包、便携包与校验文件位于 `artifacts/v版本号`。测试在 `.build` 生成独立目录，使用合成照片和自己的浏览器配置。带 `-WithUI` 时还要在有桌面的会话中运行交互检查，截图和日志保存在该次测试目录。

复现长任务时运行 `./scripts/test-windows.ps1 -Stress`，逐张对 1,021 个合成样本进行快速分组与精细评分。样本包含重复帧，适合检查长任务能否完成。真实连拍的分组准确度和大批高分辨率 RAW 的资源占用需要另测。常规检查会主动结束一次测试用的推理进程，验证恢复逻辑，因此测试目录的 `profile/analysis.log` 会出现一次异常退出记录。
