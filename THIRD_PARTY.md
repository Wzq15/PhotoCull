# PhotoCull 第三方组件

- [LibRaw 0.22.3](https://www.libraw.org/data/LibRaw-0.22.3-Win64.zip) 使用原版动态库，采用 CDDL 1.0。链接中的压缩包提供对应源码。版权声明及许可见同目录 COPYRIGHT、LICENSE.CDDL。
- 尼康高效率 RAW 的全尺寸解码由独立的 libraw_he.dll 提供，使用 [LibRaw fcee3c43](https://github.com/LibRaw/LibRaw/tree/fcee3c438e3a813373bb74dc8ffea75969a54c34)。按 CDDL 1.0 分发，见 LICENSE.CDDL 和 LibRaw-HE-COPYRIGHT.txt。[对应的完整源码 ZIP](https://codeload.github.com/LibRaw/LibRaw/zip/fcee3c438e3a813373bb74dc8ffea75969a54c34) 由 scripts/build-nikon.ps1 校验后直接编译，未修改上游源码。
- [MetadataExtractor 2.9.3](https://github.com/drewnoakes/metadata-extractor-dotnet) © Drew Noakes and contributors 2002–2026, Imazen LLC 2014，见 Apache-2.0.txt。
- [XmpCore 6.1.10.1](https://github.com/drewnoakes/xmp-core-dotnet) © 2015–2021 XmpCore contributors，源自 Adobe Systems Incorporated 的 XMP SDK，见 XMP-BSD.txt。
- Microsoft WebView2 SDK 用于承载本地界面。发行包包含 SDK 的许可和声明。WebView2 Runtime 由系统另行提供。
- [.NET 10](https://github.com/dotnet/runtime) 与 [WPF](https://github.com/dotnet/wpf) 使用自包含部署。
- [MobileNetV2 opset 12](https://github.com/onnx/models/tree/c5cae0f1942c8d7727372c7b1f6b485aa39e4421/validated/vision/classification/mobilenet) 来自 ONNX Model Zoo，原始 FP32 权重，使用 Apache 2.0 许可，见 Apache-2.0.txt。
- [ONNX Runtime DirectML 1.24.4](https://github.com/microsoft/onnxruntime) © Microsoft Corporation，使用 MIT 许可，见 ONNXRuntime-LICENSE 与 ONNXRuntime-ThirdPartyNotices.txt。
- [Microsoft.AI.DirectML 1.15.4](https://www.nuget.org/packages/Microsoft.AI.DirectML/1.15.4) © Microsoft Corporation，见 DirectML.txt。
- [OpenVINO.runtime.win 2025.4.0](https://www.nuget.org/packages/OpenVINO.runtime.win/2025.4.0) 用于 Intel NPU，见 OpenVINO.txt。
- [YOLOX](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/object_detection_yolox) 的 object_detection_yolox_2022nov.onnx，源自 [Megvii YOLOX](https://github.com/Megvii-BaseDetection/YOLOX)，Apache 2.0。仅用于定位技术质量采样区域。
- [OpenCV contrib BRISQUE](https://github.com/opencv/opencv_contrib/tree/4.12.0/modules/quality/samples) 使用 LIVE SVR 模型及特征范围，Apache 2.0。PhotoCull 在 C# 中计算双尺度特征，预览分数可能与 OpenCV 默认实现不同。
- [YuNet 2023mar](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_detection_yunet) © Shiqi Yu，MIT，见 YuNet.txt。
- [MediaPipe Face Landmarker](https://huggingface.co/t9749/mediapipe-face-landmarker-onnx/tree/5c3cc92b90fee044d05504404ed52983b3fd8eab) 的关键点 ONNX 权重，Apache 2.0，见 Apache-2.0.txt。
