# scripts → Spring Boot 迁移设计

把 `scripts` 仓库改造成一个 Spring Boot 应用：前端只留 UI，凡是“持续吃 CPU/内存、需要联网、需要跑模型”的重活全部下沉到 Java 后端。触发点是浏览器端 whisper 实时字幕跑几分钟就卡死（单线程 WASM 占满主线程 → HLS 缓冲被饿死）。

## 0. 已定决策

- ASR 引擎：**whisper.cpp 经 JNI**（CPU 上跑英文直播实时性最好，复用 ggml 模型）。
- 范围：**整个 `scripts` 仓库**做成一个 Spring Boot 工程。
- 语义搜索（MiniLM）：**暂留前端**（一次性短查询，前端没问题），本次不动。
- 版本：**Java 21 (LTS) + Spring Boot 3.3.x + Maven**。

## 1. 工具链前提（本机已核实）

- `JAVA_HOME = C:\Users\ICN00069\.jdks\ms-21.0.9`（JDK 21 可用）。
- 系统 `mvn` 是 **3.3.9，太老**（Spring Boot 3.x 要求 ≥ 3.6.3）。→ 项目自带 **Maven Wrapper `mvnw`，钉 3.9.9**，构建只走 wrapper，不碰系统 mvn。
- Maven Central 与 maven.aliyun.com 均 200 可达，能拉依赖。

## 2. 目标目录结构（关键：现有页面文件先不物理移动）

```
scripts/                         ← Spring Boot 工程根
├── pom.xml
├── mvnw / mvnw.cmd / .mvn/wrapper/
├── src/main/java/com/icn/scripts/
│   ├── ScriptsApplication.java
│   ├── config/
│   │   ├── AppProperties.java        # 静态目录白名单、模型路径等
│   │   └── WebResourceConfig.java    # 把现有目录按原 URL 映射为静态资源
│   ├── web/
│   │   ├── ProxyController.java      # 移植 proxy.js 的 /proxy?url=
│   │   └── HealthController.java     # /health
│   └── asr/                          # Stage 2
│       ├── AsrController.java        # /asr/stream (SSE) 或 /asr (REST)
│       ├── WhisperService.java       # 封装 whisper.cpp JNI
│       └── StreamTranscriber.java    # 拉 CGTN 流→解码16k PCM→VAD→whisper→出字幕
├── src/main/resources/
│   ├── application.yml
│   └── native/                       # Stage 2: whisper.cpp 的 .dll/.so + ggml 模型引用
├── vocab/  friends/  seo/  index.html  *.txt   # 原样保留，由后端按路径托管
```

为什么“先不移动文件”：`index.html` 470KB、`friends/`、`seo/` 与 ASR 无关，物理搬迁风险大且无收益。用 `WebResourceConfig` 把仓库根下的这些目录以原 URL 暴露即可，行为与 `proxy.js` 的静态服务一致。等 Stage 2 稳定后，若要“标准 Maven 布局”再单独做一次搬迁提交。

## 3. 分阶段

### Stage 1（本次，安全、可回退）
1. `pom.xml` + Maven Wrapper(3.9.9) + `ScriptsApplication` + `application.yml`。
2. `WebResourceConfig`：`/vocab/**`、`/friends/**`、`/seo/**`、`/index.html`、`/*.txt` 等映射到仓库根对应目录；`/` 默认跳 `/vocab/dashboard.html`。
3. `ProxyController` + `HealthController`：1:1 移植 `proxy.js` 的 `/proxy?url=`（跟随重定向、注入 CORS、20s 超时、仅 http(s)）与 `/health`。
4. 验证：`mvnw spring-boot:run`，`curl /health`、`curl /vocab/dashboard.html`、`curl "/proxy?url=..."` 均通过。
5. 现有 `proxy.js` 暂保留（不删），作为对照，稳定后再移除。

### Stage 2（需先定 JNI 绑定，见第 5 节）
1. 后端拉流：给定频道 URL（HLS/mp3），后端 ffmpeg 或 Java 解码为 16k 单声道 PCM。
2. VAD 切句 → whisper.cpp 转写 → 文本行。
3. 传输：SSE（简单）或 WebSocket（双向）。前端 `liveToggleASR` 改为“开字幕=订阅后端 `/asr/stream?channel=<url>`”，删掉浏览器内 `liveEnsureModel/liveMaybe/AudioWorklet/whisper` 全部逻辑与 `model/`、`vendor/` 依赖。
4. 命中词云 `radioHitsIngest` 改吃后端推回的字幕文本。

## 4. 前端改动范围（Stage 2 才动，Stage 1 不改前端）

- 删除：`liveEnsureModel()`、`liveMaybe()`、`liveEnsureGraph()`/`liveSPFallback()`、`liveDownsample/livePushSamples/liveTake`、`LIVE.asr` 里模型相关字段、`vendor/`、`model/whisper*` 的加载。
- 新增：`EventSource('/asr/stream?channel='+url)`，`onmessage` 把 `{t,text}` 交给现有 `liveAppendText()`（复用渲染与噪声过滤）。
- 语义搜索、词云、其它页面：不动。

## 5. 待确认的最大不确定点（Stage 2 开工前定）

1. **whisper.cpp 的 Java 绑定选型**：whisper.cpp 官方仓库带 `bindings/java`(JNI) 与 `examples/whisper.java`，但需要自己编译出本地库；社区 Maven 封装质量参差。要么走官方 JNI 自编，要么选一个可信的已发布 artifact。这一步决定 pom 依赖与 `native/` 产物，**没定之前不写 Stage 2 代码**。
2. **音频解码**：CGTN 是 AAC/MP3 流。whisper.cpp 只吃 16k PCM。解码用系统 `ffmpeg`（需装）还是纯 Java（`javafx`/`mp3spi`/`FFmpegFrameGrabber` via JavaCV）——JavaCV 会拖一大坨 native 依赖，需权衡。
3. **部署形态**：Spring Boot 打成 fat-jar 放腾讯云跑；whisper.cpp 的 `.so` + ggml 模型要随包或放服务器固定路径。Nginx 反代到该 jar 端口即可，`model/`、`vendor/` 不再需要发到前端目录。

## 6. 回滚

Stage 1 全部是**新增文件**（pom/src/.mvn），不改现有 html/js。若 Spring Boot 起不来，直接删这些新增目录即可回到纯静态 + `proxy.js` 的现状，零损失。
