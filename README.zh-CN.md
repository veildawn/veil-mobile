# Veil Mobile

Expo SDK 58（Expo 58.1.4、React Native 0.88.2、React 19.3.0）手机端。iOS 开发版和内测版都包含与配对版 Veil Mac 连接的原生模块。Expo Go 和 Android 当前只提供界面预览，不会产生假配对或假消息。

## 连接 Mac

首次打开或添加 Mac 时，在 Mac「设置 → 宿主功能 → 手机访问」显示配对二维码。在手机上点「扫描配对二维码」或「使用配对码」。手机自动读取其中的直连地址和可用的中继信息，在 Mac 上核对指纹并批准后保存连接。

[全屏扫码](design/screens/scanner-photo.png) · [扫码录屏](design/screens/scanner.mp4) · [配对流程](design/screens/pairing-flow.png) · [配对动效](design/screens/pairing-motion.mp4)（iOS 模拟器，使用模拟取景画面、测试二维码和模拟 Mac 确认流程）

- 默认无需选择线路。「高级连接设置」可留空，也可以指定直连 IP 和 UDP 端口，例如 `192.0.2.1:1234` 或 `[2001:db8::1]:1234`。
- 全屏扫码时，将 Mac 上的二维码放进中央取景框。点底部「使用配对码」可直接切换到手动输入。
- 点「扫描配对二维码」，再点扫码页右上角的「从相册选择」，即可读取二维码截图。无需相机权限，图片在手机上识别。若图中有多个不同的配对码，请裁剪到只保留一个后重试。
- 如果填写 HTTPS 地址，手机会核对配对码中的中继地址。两者不一致时会停止配对。自建中继的一次性登记码只在 Mac 上使用。
- 在设备列表轻点 Mac 旁的「… → 连接设置」可查看地址。修改时需用这台 Mac 的新配对码重新配对。

设备列表和切换菜单只监听可见的 Mac，设备较多时可以按名称搜索。绿色链环表示直连，蓝色地球表示已连接中继，灰色减号表示离线。使用新版 iOS 原生模块和登记模式的新版中继时，同一中继上的 Mac 共用状态推送，每批最多 48 台。手机对局域网候选地址单独核实实际连接线路。旧版中继没有推送、订阅中断或授权失效时，列表隐藏对应的状态角标和文字。

## 使用会话

[新版会话页](design/screens/timeline/refined.png) · [新建会话](design/screens/new-conversation.png) · [空会话](design/screens/empty-conversation.png) · [模型与额度](design/screens/timeline/refined-model.png) · [11 种消息样式](design/screens/timeline/overview.png) · [深色模式](design/screens/timeline/refined-live-dark.png)（iOS 模拟器，使用合成数据）

- 只有一台已配对的 Mac 时，启动后直接进入会话列表。多台时先选设备，随后可轻点列表顶部的设备名切换。返回设备页可添加或忘记 Mac。
- 需要在 Mac 上处理的会话列在「待处理」中。「最近会话」排在「项目」前，置顶优先，其余按最近更新排序。有项目时默认预览前 5 条，点「查看全部」可展开其余会话。展开项目后，相关会话移到项目下。没有项目的会话留在「最近会话」。
- 可搜索项目名或会话标题，筛选「待处理」或「运行中」。展开「已完成与归档」可查看历史会话，归档会话需先取消归档才能发送。列表在前台自动更新，也可下拉刷新。进入会话后自动订阅实时消息，滚到顶部可加载更早的消息。网络恢复或返回前台时重新同步。
- 轻点输入栏下方的模型，查看当前模型、额度窗口、重置时间和点数。具体内容以智能体实际提供的数据为准。有全部会话发送权限时，可在直接会话中点选其他智能体，再选一个兼容当前权限模式的模型。按供应商选择账号和模型，账号列表显示供应商提供的套餐名称，同名账号会附上简短标识。仅显示模型支持的思考等级。切换时保留兼容的等级，否则使用新模型的默认值。选择会同步到 Mac，并用于后续消息。只想临时切换时，先打开「仅下一条」。
- 展开项目，点第一行的「新建会话」，选择模型后点「创建」。会话在项目主目录中以受监督模式运行，无需填写标题。在 Mac「设置 → 宿主功能 → 手机访问」中为这台手机选择「可发送和新建会话」。也可以随时改回「只读」或「可发送」。手机自动重连后应用新权限，无需重新扫码。两端需更新到协议匹配的版本。
- [iOS 消息样式录屏](design/screens/timeline/timeline.mp4)使用合成会话。工具记录默认折叠。点按分组查看单条命令或图片缩略图。点按命令打开 Shell 卡片，可分别复制命令和输出、切换自动换行。点按缩略图可放大查看。
- 默认只同步摘要。请在 Mac「设置 → 宿主功能 → 手机访问」中，为可信设备单独开启「查看命令、输出和图片」。即使已有管理权限也需要单独授权。命令和输出中可能包含敏感信息。仅在展开时读取详情，输出最多显示末尾 256 KiB。仅预览该会话在工作区或本机临时目录中查看过且未改动的 JPEG 和 PNG 图片。
- 上滑阅读时暂停自动跟随。出现新内容后，轻点输入栏上方的「有新消息」回到底部。轻点计划或执行过程可收起和展开详情。
- 轻点或长按自己发送的消息可复制文字或追加到当前草稿。回复下方可以复制、引用或分享。代码块支持折叠、横向滚动和单独复制。只有消息中标为 `diff` 或 `patch` 的代码块才显示增删统计。
- 输入栏「＋」提供相机、照片和文件，可单独发送附件或与文字一起发送。每条消息最多 10 个非空附件，总大小不超过 6 MiB。长消息默认预览约三行，计划、执行过程和代码块默认折叠。
- 在 Mac「设置 → 宿主功能 → 手机访问」中为可信手机开启「管理会话与权限」，即可发送附件，置顶、重命名和归档会话，以及切换权限。轻点输入栏下方的盾牌，查看当前智能体支持的权限模式。切换到完全访问需再次确认，智能体可修改工作区外的文件。只读会话保留阅读、复制、分享和刷新。
- 草稿按 Mac 和会话分别保存在内存中。返回列表可见草稿预览，发送失败后可重试。发送成功、清空内容、忘记对应 Mac 或应用进程退出后清除草稿。

[配对](design/screens/pairing.png) · [展开项目](design/screens/expanded.png) · [浅色会话](design/screens/conversation.png) · [深色会话](design/screens/conversation-dark.png) · [设备选择](design/screens/devices.png) · [会话列表](design/screens/threads.png)（模拟器截图，使用测试数据）

## 开发

```sh
npm ci
npm run check:deps
npm run typecheck
npm test
npm run export:mobile
```

iOS 使用 `@expo/ui` 的 SwiftUI 底部弹窗。iOS 26 及以上使用原生玻璃按钮，交互式标题和输入框使用 `expo-glass-effect`。低版本 iOS 的按钮和输入框使用纯色背景。顶部工具栏和消息操作图标由 `react-native-svg` 绘制，旧开发包需重新构建才能显示新图标。

Android 使用 [react-native-liquid-glassmorphism](https://github.com/himanshu-lal4/react-native-liquid-glassmorphism)，Android 13 及以上支持折射，Android 12 使用模糊，更早版本使用半透明底色。运行 `npm run android` 构建包含原生组件的应用。Android 版 Expo Go 使用纯色控件。

### iOS 原生构建

需要 Xcode、CocoaPods、iOS 17.5 或更高版本，以及包含 **手机配对协议 1** 的本地 Mac 源码。本项目从该源码复制对应 VP 定义，并验证 iroh Swift v1.2.0 的源文件与二进制包 SHA-256；不会复用旧手机应用代码。

```sh
VEIL_MACOS_DIR=/path/to/veil-macos-pairing-branch npm run native:prepare
if [ -d ios ]; then (cd ios && pod install); fi
npm run ios
```

相册选图使用系统照片选择器。已有的 iOS 开发包需要在安装依赖后重新构建，才能使用这个入口。

实时订阅、额度、模型选择与项目会话新建需要同时更新 Mac 宿主和 iOS 原生模块。原生准备步骤同时从 Mac 文案目录导入适用的中英文错误和通知。请重新运行上述准备和构建步骤，之后仅更改 JavaScript 时可用 `npm run start:dev`。如果 Mac 端协议定义发生变化，请重新运行准备和构建步骤。

Mac 端也需要配对专用实现和配套的 `veil-link` 侧车。不要用尚未集成此功能的已发布 Mac 0.1.6 替代。Mac 端工作分支的 `Docs/MobilePairing.zh-CN.md` 记录了协议；当前没有发布用的双架构侧车安装包。

1. 在 Mac 的 Veil 设置中打开「手机访问」，显示配对二维码。默认只读；仅在你需要手机发送文本时打开该权限。
2. 手机扫码或粘贴配对码。比对两个屏幕的设备指纹，匹配后在 Mac 上确认。
3. 新配对可查看所有现有和新增会话。原有单会话授权需重新配对才能扩大范围。会话打开时会实时同步。在 Mac 移除手机可撤销访问。

Expo SDK 58 的 iOS 开发包已在 arm64 iOS 26.5 模拟器上编译并运行。使用本地 Mac 测试宿主与合成会话，验证了配对授权、收发文本、跨客户端实时同步、新建项目会话、选择模型和草稿恢复。另有隔离测试覆盖设备 Keychain、消息去重、只读、拒绝未授权请求与撤权。未测试真实 iPhone 或公网中继。iOS 支持直连和使用登记机制的 HTTPS 中继。请先在 Mac 上配置中继，再配对手机。尚不支持 Android 原生连接。

### 通过 Expo 在指定 iPhone 上内测

`preview` 使用 Ad Hoc 签名，生成可独立安装的 Release 版（`com.veildawn.code.mobile`）。首次构建或协议更新后，先按上面的步骤运行 `native:prepare`。`.easignore` 会将本地准备好的 Swift 协议和 iroh 依赖一起发给 Expo，在云端重新生成 iOS 工程。

在项目根目录运行以下命令。`npm run ios:preview` 使用 EAS CLI 28.5.0，支持未初始化 Git 的本地目录。旧版 EAS CLI 登录 Apple 时可能报 [iTunes service key is empty](https://github.com/expo/eas-cli/issues/4392)。

1. 仅在添加新设备时运行 `EAS_NO_VCS=1 npx eas-cli@28.5.0 device:create`。在 **Developer Portal** 中只选要测试的设备，或选 **Website** 并用 iPhone 扫码登记。
2. 运行 `npm run ios:preview`。首次签名时按终端提示登录 Apple 开发者账号，完成双重认证，确认设备列表。
3. 在已登记的 iPhone 上打开构建完成后的安装链接，点 **Install**。以后添加设备时，登记后可用 `EAS_NO_VCS=1 npx eas-cli@28.5.0 build:resign --platform ios --target-profile preview` 重新签名已有的包。

[English](README.md)
