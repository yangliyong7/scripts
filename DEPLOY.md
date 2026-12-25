# 部署手册 · 语义搜索 & 语音转文字（离线自托管模型）

适用文件：`src/main/resources/static/dashboard.html`
目标：让「词频页-语义搜索」和「直播/播客-语音转文字」在**不访问 huggingface / jsdelivr** 的前提下，从你自己的 Nginx 站点离线加载模型。

---

## 0. 一句话原理

页面用 `@xenova/transformers` 在浏览器里跑模型。以前库和模型都从国外 CDN 现下，国内网络经常失败。现在改成**全部放在本站**：浏览器只从 `dashboard.html` 同目录下的 `vendor/`（推理库）和 `model/`（模型权重）取文件。
所以部署的关键只有一件事：**下面这些文件必须在服务器上、和 dashboard.html 保持同样的相对路径**。缺任何一个，对应功能就会报“模型加载失败”。

> 注意：必须用 **http(s)** 访问（Nginx 正常提供即可）。用 `file://` 双击打开一定失败——浏览器禁止从 file:// 加载 ES 模块和本地模型。

---

## 1. 服务器目录结构（必须长这样）

```
<网站根>/                         # Nginx root 指向的目录
├── dashboard.html
├── js/
│   ├── vocab.js                  # 词库引导器：运行时从后端 /api/vocab/all + /api/vocab/cats 拉取，填充 window.VOCAB / VOCAB_CATS / VOCAB_SENTENCES（数据源＝MySQL；已取代并删除旧的 data.js）
│   ├── vectors.js                # 语义搜索用的预存向量(约4MB) —— 必须存在
│   ├── roots.js / extras.js / paraphrase.js
├── vendor/transformers/          # 推理库 + WASM（约 38MB）
│   ├── transformers.min.js
│   ├── ort-wasm-simd.wasm
│   ├── ort-wasm-simd-threaded.wasm
│   ├── ort-wasm.wasm
│   └── ort-wasm-threaded.wasm
└── model/
    ├── Xenova/paraphrase-multilingual-MiniLM-L12-v2/   # 语义搜索模型（约 130MB）
    │   ├── config.json
    │   ├── tokenizer.json
    │   ├── tokenizer_config.json
    │   └── onnx/model_quantized.onnx
    └── Xenova/whisper-tiny.en/                          # 语音转文字模型（约 41MB）
        ├── config.json
        ├── generation_config.json
        ├── preprocessor_config.json
        ├── tokenizer.json
        ├── tokenizer_config.json
        └── onnx/
            ├── encoder_model_quantized.onnx
            └── decoder_model_merged_quantized.onnx
```

`model/` 合计约 **171MB**，`vendor/` 约 **38MB**。

---

## 2. 怎么把这些文件弄到服务器（二选一）

### 方式 A：从本机整目录拷贝（最稳，推荐）
本机的 `src/main/resources/static/model/` 和 `src/main/resources/static/vendor/` 已经备好且验证过。直接把这两个目录连同 `dashboard.html`、`js/` 一起上传到网站根目录，保持上面的层级。
- 宝塔面板 / FTP / scp 都行，例如：
  ```bash
  scp -r src/main/resources/static/model  src/main/resources/static/vendor  user@你的服务器:/网站根/
  ```

### 方式 B：在服务器上直接下载（不想传大文件时）
> 省事版：本仓库已带脚本，clone 后在仓库根目录执行 `bash tools/vocab/fetch_models.sh` 即可自动下齐 `model/` 和 `vendor/`（主源 hf-mirror，失败自动回退 huggingface）。下面手写 curl 仅等价参考。

在服务器网站根目录执行（国内服务器建议用 hf-mirror 源）：
```bash
mkdir -p vendor/transformers model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/onnx model/Xenova/whisper-tiny.en/onnx

# 1) 推理库 + WASM
JSD=https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist
curl -L -o vendor/transformers/transformers.min.js            $JSD/transformers.min.js
curl -L -o vendor/transformers/ort-wasm-simd.wasm             $JSD/ort-wasm-simd.wasm
curl -L -o vendor/transformers/ort-wasm-simd-threaded.wasm    $JSD/ort-wasm-simd-threaded.wasm
curl -L -o vendor/transformers/ort-wasm.wasm                  $JSD/ort-wasm.wasm
curl -L -o vendor/transformers/ort-wasm-threaded.wasm         $JSD/ort-wasm-threaded.wasm

# 2) 语义搜索模型
M=https://hf-mirror.com/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/main
curl -L -o model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/config.json                 $M/config.json
curl -L -o model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tokenizer.json              $M/tokenizer.json
curl -L -o model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/tokenizer_config.json       $M/tokenizer_config.json
curl -L -o model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/onnx/model_quantized.onnx   $M/onnx/model_quantized.onnx

# 3) 语音转文字模型
W=https://hf-mirror.com/Xenova/whisper-tiny.en/resolve/main
curl -L -o model/Xenova/whisper-tiny.en/config.json                    $W/config.json
curl -L -o model/Xenova/whisper-tiny.en/generation_config.json         $W/generation_config.json
curl -L -o model/Xenova/whisper-tiny.en/preprocessor_config.json       $W/preprocessor_config.json
curl -L -o model/Xenova/whisper-tiny.en/tokenizer.json                 $W/tokenizer.json
curl -L -o model/Xenova/whisper-tiny.en/tokenizer_config.json          $W/tokenizer_config.json
curl -L -o model/Xenova/whisper-tiny.en/onnx/encoder_model_quantized.onnx          $W/onnx/encoder_model_quantized.onnx
curl -L -o model/Xenova/whisper-tiny.en/onnx/decoder_model_merged_quantized.onnx   $W/onnx/decoder_model_merged_quantized.onnx
```
> 若服务器连 hf-mirror 也慢，可把 `M=`/`W=` 换成 `https://huggingface.co/...`。

---

## 3. Nginx 配置要点

只需要保证两件事：**静态文件能访问** + **`.js` 以 JS 类型返回**（浏览器加载模块脚本对 MIME 很严，`.js` 若不是 `application/javascript` 会被拒）。`.wasm` 给个正确类型更稳妥。

在 `http{}` 或对应 `server{}` 里加：
```nginx
types {
    application/wasm wasm;
}
```
（`mime.types` 默认已含 `.js → application/javascript`，一般无需改动。）

**不需要** COOP/COEP 跨域隔离头——代码已强制单线程 WASM，普通静态站即可运行。

给大文件开 gzip 可选（`.onnx`/`.wasm` 已是压缩态，收益不大；`.js`/`tokenizer.json` 建议 gzip）。

---

## 4. 部署后自检（照做一遍即可确认）

在服务器本机或本地对线上域名执行：
```bash
BASE=https://你的域名        # 例如 https://xxx.com/vocab
for f in \
  vendor/transformers/transformers.min.js \
  vendor/transformers/ort-wasm-simd.wasm \
  model/Xenova/paraphrase-multilingual-MiniLM-L12-v2/onnx/model_quantized.onnx \
  model/Xenova/whisper-tiny.en/onnx/encoder_model_quantized.onnx \
  model/Xenova/whisper-tiny.en/onnx/decoder_model_merged_quantized.onnx \
  js/vectors.js ; do
  echo "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$BASE/$f")  <-  $f"
done
```
期望：每行都是 `200`，且 `transformers.min.js` 的类型含 `javascript`、`.wasm` 为 `application/wasm`。

浏览器验证：
1. 打开 `https://你的域名/dashboard.html`，地址栏必须是 **http/https**。
2. 词频页点「语义」→ 输入中文（如「责备」）→ 首次提示加载本地模型，几秒后出结果即成功。
3. 播放 CGTN → 开字幕 → 首次约 41MB 加载，就绪后出字幕即成功。
4. 全程 F12 的 Network 里**不应**出现对 huggingface.co / jsdelivr 的请求（出现说明没走本地，多半是文件缺失触发了联网兜底）。

---

## 5. 故障对照表

| 现象 | 大概率原因 | 处理 |
|---|---|---|
| 报 “Failed to fetch dynamically imported module: file:///...” | 用 file:// 打开了 | 改用 http(s) 访问 |
| 报 “本地模型加载失败：...” | model/ 或 vendor/ 缺文件 / 路径不对 | 对照第 1 节补齐；F12 Network 看哪个 404 |
| 语义/字幕一直卡在“加载模型中” | `.js` MIME 不对被拒，或 `.wasm` 404 | 加第 3 节 `types`；确认 vendor 下 4 个 wasm 都在 |
| 页面转而去连 jsdelivr/huggingface | 本地文件缺失，触发了联网兜底 | 补齐文件即可（兜底只是保险，不该常态触发） |
| 字幕延迟几秒 / 偶发卡顿 | 单线程 WASM 在主线程推理，机器弱时会慢 | 已默认用更轻的 `whisper-tiny.en` 并自动丢弃积压音频跟上直播；如需更高准确率可把 `LIVE.asr.model` 换回 `Xenova/whisper-base.en`（更重更慢，需另下该模型到 model/） |

---

## 6. 关于 git（给 openclaw / CI 的说明）

`model/` 里的 `model_quantized.onnx` 实测 **112.8MB**（`model/` 合计约 171MB、`vendor/` 约 38MB），**超过 GitHub 单文件 100MB 限制**，Bitbucket 等也有类似限制。因此本仓库按下面的约定处理：

- **代码入库**：`dashboard.html`、`js/`、`tools/`、本手册。
- **大文件不入库**：`src/main/resources/static/model/`、`src/main/resources/static/vendor/` 已写入 `.gitignore`，改用第 2 节方式 A/B 单独部署到服务器。
- 若一定要版本化，用 Git LFS（需额外配置，克隆会变慢）。

也就是说：**部署工具只 clone 代码是不够的，必须额外保证 `model/` 和 `vendor/` 落到网站根目录**。clone 之后固定先跑一次：

```bash
bash tools/vocab/fetch_models.sh
```

脚本默认走 hf-mirror，失败自动回退 huggingface.co；已存在的文件会跳过，可反复执行。跑完会打印 `model` 和 `vendor` 的体积，正常约 205MB / 38MB —— 对不上就是有文件没下全，按第 1 节补齐。
服务器无法出外网时改用第 2 节方式 A（scp 整目录上传）。

---

## 7. 整句朗读（Kokoro 本地 TTS）

例句朗读不再用有道（有道对整句基本 500，逐词拼被否），改成**本机跑的 Kokoro-82M 神经 TTS**：

```
浏览器  → /api/tts?text=整句   → Spring Boot(8081) → 127.0.0.1:8099 Kokoro → mp3
                                                         ↳ 缓存 /var/www/vocab/audio/<sha1>.mp3
单词仍走  → /api/pronounce/<word> → 有道 dictvoice（词典真人音）
```

**模型权重 ~197MB 不入 git**（超过 GitHub 单文件限制，同 model/、vendor/ 策略），clone 之后补一次：

```bash
bash tools/fetch_kokoro.sh        # 模型 + python 依赖(/opt/kokoro-deps) + kokoro_onnx 包(/opt/kokoro-lib)
sudo cp tools/kokoro-tts.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now kokoro-tts
curl -s http://127.0.0.1:8099/health     # {"ok":true,"ready":true}
```

依赖/踩坑：
- `onnxruntime` 必须 **1.19.2**（1.32 加载本模型会 segfault）；脚本里已钉死
- `pip` 国内走 `https://mirrors.tencentyun.com/pypi/simple`（脚本默认）
- GitHub release 直连很慢会断，脚本用 `gh-proxy.com` + `curl -C -` 反复续传到字节数匹配
- 跨机部署时改 `tools/kokoro-tts.service` 里的 `WorkingDirectory`/`ExecStart` 路径
- nginx 需放行 `/api/tts`（见 www.easybuyvip.com 配置；本机 nginx 在 `/usr/sbin/nginx`）
- 改了 `dashboard.html` 必须重新 `mvnw package`（它是 jar 内静态资源）

### 8. 为什么改完静态页面后 admin.easybuyvip.com 还是旧的

`admin.easybuyvip.com` 的 nginx 是 **`proxy_pass http://127.0.0.1:8081`**（整个 admin 站都是
Spring Boot 提供的静态资源，来自 `target/scripts-0.1.0.jar` 里的 `BOOT-INF/classes/static/`）。

而 `tools/deploy_vocab.sh` 只把文件拷到 **/var/www/vocab/**（www.easybuyvip.com 用 nginx 直接服务），
**不会更新 jar 里的副本**。所以：

| 域名 | 静态文件来自 | 改完怎么生效 |
|---|---|---|
| www.easybuyvip.com | /var/www/vocab/ | `sh tools/deploy_vocab.sh` |
| admin.easybuyvip.com | jar 内 BOOT-INF/classes/static/ | `sh tools/restart_scripts.sh`（= mvnw package + systemctl restart） |

结论：**改了 `*.html` / `*.js` 等静态文件后，两个都要跑一遍**（www 拷文件、admin 重打 jar），否则 admin 站还是旧页面。纯**数据**改动（改词条）不用管这条——页面从后端读 MySQL DB，写库脚本跑完即生效，无需重发 jar。

### 9. ~~mysql 与 data.js 的同步~~（日常已不需要，方向已反过来）

**这一步不再是常规操作。** 现在 MySQL `vocabulary.vocab_word` 是唯一数据源，`/api/vocab/all` 直接读它；所有改词脚本都直接写库（见第 11 节），改完库接口即返回新数据，不存在"先改 data.js 再 sync 进库"这回事。`data.js` 已从仓库删除（历史版本仍可在 git 里查），日常不编辑、也不用往库里同步。

`tools/sync_mysql.py` 只保留为 **bootstrap / 灾备**用途——需要把某份历史 `data.js` 快照整体灌回库（比如重建库）时才手动跑：

```bash
python3 tools/sync_mysql.py --check     # 看这份 data.js 与库的差异
python3 tools/sync_mysql.py             # 增量写入（新增/更新）
python3 tools/sync_mysql.py --prune     # 顺带删掉 data.js 里已不存在的词
```

日常增删改词条请直接用写库脚本（`fill_*` / `move_words` / `sync_sentences` / `vocab_merge_apply`），别再碰 data.js，也不用跑上面的 sync。

### 10. 词库改为后端 MySQL 供数（data.js → js/vocab.js）

之前 `encyclopedia.html`、`spelling-trainer.html`、`read/A–Z.html`（26 个）都直接 `<script src="js/data.js">`，把 8000 条词库 + 26 个分类硬编码进前端。现在统一走后端：

- 新增引导脚本 **`js/vocab.js`**：用同步 XHR 依次请求 `GET /api/vocab/all`（词，按 id 升序，与 `vectors.js` 下标对齐）和 `GET /api/vocab/cats`（分类），填充 `window.VOCAB` / `window.VOCAB_CATS` / `window.VOCAB_SENTENCES`。用**同步** XHR 是为了保持脚本解析期即可读到这些全局变量（和原来 data.js 的时序一致，下游主脚本无需改）。
- 上面那 28 个页面的引用已由 `js/data.js` 批量改成 `js/vocab.js`。`js/data.js` 已从仓库删除（历史版本在 git 里可查，灾备时按需取回）。
- 后端相应新增 `vocab_category`（一级）+ `vocab_subcategory`（二级，`cat_code` 外键 → `vocab_category.code`，`ON DELETE RESTRICT ON UPDATE CASCADE`）两表，以及 `VocabCategory`/`VocabSubcategory` 实体和对应 Mapper。`VocabService.listCategories()` 按 `sort_order` 升序返回一级，并把每个一级的 `subs`（来自 `vocab_subcategory`，按 `cat_code`+`sort_order` 升序）装配进去，一/二级 count 都按 `vocab_word` 实时聚合。`GET /api/vocab/cats` 因此返回**带 subs 子数组**的裸数组。
- `encyclopedia.html` 原本把二级分类清单（有哪些、叫什么、顺序）硬编码在一段 `secondary-taxonomy` JSON island 里；现已**删除该 island，二级分类唯一来源是后端** —— 页面用 `window.VOCAB_CATS[].subs` 构建 taxonomy（键 `cat-<label>`，值 `[code,label]`）。因此**每个环境必须先跑 `vocab_subcategory` 的种子 SQL**，否则 `/api/vocab/cats` 不带 subs，页面就没有二级筛选（一级浏览不受影响）。二级"每个组多少词/样例词"仍由词的 `sub` 现聚。

**`vocab_category` / `vocab_subcategory` 是一次性 DDL + 种子，`sync_mysql.py` 只管 `vocab_word`（词）不管这两张分类表，必须每个环境手动跑一次 SQL**（dev/sit/prod 都要）：

```bash
# 表结构 + 26 条分类种子都在 src/main/resources/sql/vocabulary.sql 末尾
# ⚠️ icon 列存的是 emoji，连接字符集必须是 utf8mb4，否则报 ERROR 1366 (Incorrect string value)
mysql --default-character-set=utf8mb4 -h127.0.0.1 -P3306 -uscripts -p'xxx' vocabulary \
  < src/main/resources/sql/vocabulary.sql
```

`vocabulary.sql` 里两张分类表都用 `ON DUPLICATE KEY UPDATE`，可反复执行：`vocab_category` 按 `uk_code(code)` 去重更新，`vocab_subcategory` 按 `uk_cat_sub(cat_code,code)` 去重更新，只刷 label/color/icon/sort_order，**不存 count**（词条数一律由 `/api/vocab/cats` 端点按 `vocab_word` 实时聚合），不会重复插行。跑完核对：

```sql
SELECT COUNT(*) FROM vocab_category;          -- 期望 26
SELECT COUNT(*) FROM vocab_subcategory;       -- 期望 195
-- 外键关联 + 每个一级的二级数（law 应为 9）
SELECT c.label, COUNT(s.id) subs FROM vocab_category c
  LEFT JOIN vocab_subcategory s ON s.cat_code = c.code
  GROUP BY c.code ORDER BY c.sort_order;
SELECT code,label,icon,sort_order FROM vocab_category ORDER BY sort_order;  -- icon 应显示为 emoji
```

依赖关系：**词/分类都来自同一个 `vocabulary` 库**，所以第 8 节那套 jar 重发流程不变——改了 `js/vocab.js`、页面或后端 Java 类，`admin.easybuyvip.com` 侧要 `sh tools/restart_scripts.sh`（= mvnw package + systemctl restart）才生效；`tools/deploy_vocab.sh` 只拷静态文件到 `/var/www/vocab/`，不会重打 jar、也不会跑分类 SQL。

### 11. 所有改词库的脚本：只写数据库，不再改 data.js

既然 MySQL `vocabulary.vocab_word` 是唯一数据源，凡是**修改词条**的工具都改成「从库里读、把结果写回库」，不再就地重写 `static/js/data.js`。共用一个访问层 **`tools/vocabdb.py`**（`load_words` / `apply_updates` 字段级 UPDATE / `upsert_words` / `load_categories`+`upsert_categories` / `load_subcategories`+`upsert_subcategories`），一律用「字节流」把 SQL 喂给 `mysql` CLI，绕开 Windows 默认 GBK 文本模式遇中文/emoji 卡死的老问题。

各脚本现状：

- `tools/fill_meanings.py` —— 有道补中文释义 → 写 `vocab_word.meaning`（只填空、不覆盖）。
- `tools/fill_phonetics.py` —— 有道补音标 → 写 `vocab_word.phonetic`（只填空）。
- `tools/fill_memo.py` —— DeepSeek 生成记忆技巧 → 写 `vocab_word.memo`。
- `tools/sync_sentences.py` —— 把 `pre-sentence.txt`/`sentence.txt` 灌进 `vocab_word.sentence`；`tools/hooks/sync_sentences.sh` 是它的部署钩子。
- `tools/move_words.py` —— 移动词条的一级/二级分类，一级 code/主题色读 `vocab_category`、二级 code 读 `vocab_subcategory`，写回 `vocab_word` 的 `cat/catLabel/c/sub/subLabel`。
- `tools/vocab_merge_data.js` —— 旧的 bootstrap 抓取器，已不再写 data.js，改为导出 `tools/vocab_merge.VOCAB.json`/`vocab_merge.CATS.json`，再由 `tools/vocab_merge_apply.py` upsert 进三张表（词 upsert 用 `only_present=True`，不会把 scrape 没产出的 `freq/memo` 冲空）。

连接参数统一：`--host/--port/--user/--password/--database`，或环境变量 `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE`；留空则走 `vocabdb` 里的本机默认（库名 `vocabulary`）。

**Windows 跑这些脚本务必带** `PYTHONUTF8=1 PYTHONIOENCODING=utf-8`，并确保 `mysql` CLI 在 PATH 里，否则中文/emoji 会让子进程编码阻塞。示例：

```bash
export PATH="$PATH:/path/to/mysql-8.4.x/bin"
PYTHONUTF8=1 PYTHONIOENCODING=utf-8 python tools/sync_sentences.py \
  --host 127.0.0.1 --port 3306 --user scripts --password 'xxx' --database vocabulary
```

`tools/sync_mysql.py` 定位也从「日常同步」降级为「导入器/灾备」：把某份历史 `data.js` 快照灌回库时才用，日常增改请直接用上面这些写库脚本。

另外，**读取**词表来生成派生文件 / 自测的工具也已全部改从 DB 取数，不再依赖磁盘上那份冻结的 `data.js`，并且都按后端 `listAll`（`vocab_word` id 升序）的对齐口径取词，以保证与 `vectors.js` 下标一致：

- `tools/vocab/gen_vectors.js`、`tools/vocab/test_zh_search.js`、`tools/vocab/test_selfhost.js`、`tools/vocab/gen_extras.js` → 用 Node `fetch` 调 `GET /api/vocab/all`（可用 `--api=` 参数或 `VOCAB_API` 环境变量覆盖，默认 `http://localhost:8081/api/vocab/all`，需 Spring Boot 在 8081 运行）。
- `tools/gen_roots.py` → 经 `tools/vocabdb.py` 的 `load_words` 直接读库（同样的 id 升序）。

这些工具跑之前必须先起后端（`sh tools/restart_scripts.sh`），否则取不到词表。
