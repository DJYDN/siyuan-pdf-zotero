# SiYuan PDF × Zotero

![SiYuan PDF × Zotero](docs/screenshots/cover.png)

[![SiYuan](https://img.shields.io/badge/SiYuan-3.8.7%2B-4f63d2)](https://b3log.org/siyuan/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

在思源笔记里完成 **PDF 阅读、PDF++ 风格标注回跳、本地公式 OCR、免费划词翻译、本地整篇 PDF 翻译、Zotero 引文、文献矩阵、默认笔记模板、PDF 问答与 AI 自动化**。

本地优先：不修改原始 PDF、不写 Zotero 数据库、OCR 与翻译服务全部跑在本机。

当前版本：**v0.9.99** · [最新发布](https://github.com/DJYDN/siyuan-pdf-zotero/releases/latest)

---

## 亮点

- **本地公式 OCR 三引擎**：Texo（20M 轻量 ONNX，公式最快）/ UniMERNet（公式）/ Pix2Text（公式 + 文本 + 混合），可只装一个或同时装；公式按优先级自动降级，三个引擎包都自带 Python 运行时，解压选目录即用。
- **Texo 风格识别弹窗**：来源图 + LaTeX 源码编辑 + KaTeX/MathLive 渲染同屏；复制/自动复制支持 LaTeX、`$...$`、`$$...$$`、`\(...\)`、`\[...\]`、align、equation、Markdown、Typst、MathML。
- **超长公式自动排版**：OCR 结果自动安全换行 + 缩进 + 压缩 `\,` 噪声，渲染结果不变；已有公式块右键「格式化公式」。
- **翻译全免费起步**：划词翻译内置 Bing / MyMemory 无需 Key；整篇 PDF 可本地跑 PDF2zh（双语对照/纯译文），也可用个人 Doc2X 账号；解析与翻译历史统一在 Dock「解析翻译」中管理。
- **PDF++ 式阅读**：高亮、摘录、区域截图、区域链接、点击笔记回跳原位、悬浮预览 PDF 内链与标注卡片。
- **阅读统计（新）**：在思源里读 PDF 时自动记录每页停留时长，派生出进度、状态、时长、最近阅读；列表带细进度条。
- **评级与期刊标签（新）**：列表行内五星打分 + 一句话简记；接入 easyScholar（自备密钥）显示分区 / 影响因子，矩阵自动汇总。
- **文献网络（新）**：右键文献按 Connected Papers 方式展开先期 / 衍生工作，节点大小=被引、颜色=年份、距离=共被引相似度，可直接把节点加入文献矩阵。
- **文献矩阵画廊（新）**：矩阵第四种视图，条目 / 笔记 / 标注三种卡片墙；封面、评级、简记、阅读状态一屏浏览，可切布局与字段。
- **Zotero 深度集成**：Local API 搜索、Collection 过滤、结构化引文、121 种 CSL 样式、引文编号自动刷新。
- **研究记忆与知识图谱（0.9.99）**：把读过的文献沉淀成可审阅的主张库——每条主张的来源关系分「已定位摘录」「已审阅支持」，AI 只能提候选，不能自己盖章；领域认识可作证据，研究路径只作导航，偏好只影响工作方式；公式、适用条件、分歧与用户决定都可记录、可回退。
- **问答回答分层（0.9.99）**：作者原话、跨文献综合、用户假设、模型推测、未知分别标注；历史 AI 回答标记为「非证据」；证据不足时明确弃答，不再硬编。
- **数据改动可控（0.9.99）**：写入统一走「草稿 → 校验 → 串行落盘 → 成功后才发布」，保存被拒或并发冲突不改变当前状态；迁移前写只读快照，并提供只读审计预览与副本回滚演练。
- **设置已重构**：5 个一级页 + 全局搜索 + 即时生效；需要重启服务的项通过顶部「立即应用」统一生效。

---

## 界面预览

<details>
<summary><b>Dock 面板与阅读入口</b></summary>

![Dock](docs/screenshots/dock.png)

右侧 Dock 统一承载继续阅读、Zotero 文献、译文历史；PDF 工具栏提供 OCR、翻译、标注、问答入口。
</details>

<details>
<summary><b>笔记中的图片 / 高亮文本回跳 PDF</b></summary>

![图片回跳动图](docs/screenshots/backjump-image-demo.gif)

![高亮文本回跳动图](docs/screenshots/backjump-highlight-demo.gif)

笔记里的区域截图和高亮摘录都带来源链接：点击回到 PDF 对应页面，并把原来的区域/原文高亮出来。
</details>

<details>
<summary><b>免费划词翻译</b></summary>

![划词翻译动图](docs/screenshots/translation-selection-demo.gif)

![划词翻译](docs/screenshots/translation-selection.png)

内置 Bing / MyMemory 免费服务，无需 API Key；译文可直接复制或写入标注。
</details>

<details>
<summary><b>本地整篇 PDF 翻译（PDF2zh）</b></summary>

![整篇翻译](docs/screenshots/translation-whole.png)

本地 PDF2zh 翻译，进度与日志实时可见（ESC 可退出等待），支持双语对照/纯译文与译文历史。
</details>

<details>
<summary><b>免费公式识别</b></summary>

![OCR 插入动图](docs/screenshots/ocr-insert-demo.gif)

![OCR 弹窗](docs/screenshots/ocr-dialog.png)

框选公式 → Texo 风格弹窗确认（源码/渲染同屏、自动排版、10 种复制格式）→ 插入笔记。
</details>

<details>
<summary><b>OCR 引擎设置</b></summary>

![OCR 设置](docs/screenshots/ocr-settings.png)

Texo / UniMERNet / Pix2Text 三引擎独立服务，可单独启停；公式优先级失败自动降级。
</details>

<details>
<summary><b>公式源码排版</b></summary>

![公式排版](docs/screenshots/formula-format.png)

超长公式自动换行 + 缩进 + 压缩 `\,` 噪声，渲染不变；公式块右键「格式化公式」。
</details>

---

## 安装

### 1. 插件本体

1. 安装思源桌面版 **3.8.7+**；
2. 在 `设置 → 集市 → 插件` 搜索 **PDF × Zotero** 安装（集市读取 Latest Release 的 `package.zip`）；
   - 也可手动离线安装：从 [最新发布](https://github.com/DJYDN/siyuan-pdf-zotero/releases/latest) 下载 `package.zip`，在 `设置 → 集市 → 已下载 → 安装本地插件` 中选择；
   - 压缩包已按思源插件规范打包：`plugin.json`、`index.js`、`i18n/`、`styles/` 等直接位于 zip 根目录，**没有嵌套文件夹**；
3. 启用插件，右侧栏会出现 **PDF × Zotero** Dock，顶栏出现打开 PDF 的图标。

### 2. 离线功能包（按需，可选）

| 包 | 用途 | 安装方式 |
|---|---|---|
| Texo / UniMERNet / Pix2Text | 本地 OCR | 解压到固定目录 → 插件设置 → OCR → 引擎卡片选目录、启用、点「检测」 |
| PDF2zh | 本地整篇翻译 | 解压 `SiYuan-PDF2zh-Portable.zip` → 设置 → 翻译 › 整篇 → 填服务目录 → 检测 |
| OCR-Service-Portable | 旧版共用 OCR 服务 | 仅支持 Pix2Text / UniMERNet；**Texo 必须使用 OCR-Texo-Portable** |

> 三个 OCR 引擎都自带 Python 运行时，**不需要单独装 Python**。多个引擎可在设置里共用一份运行时目录以节省磁盘。
>
> 把解压后的引擎包放在插件安装目录（或插件目录下的 `services/`）时，设置页会自动索引并填入目录；PDF2zh 同理（选整包或其中的 `pdf2zh-server` 目录均可）。也可以手动点「选择目录」。

---

## 快速开始

1. 顶栏图标或 Dock「打开本地 PDF」→ 选择 PDF；Zotero 文献可在 Dock 的 Zotero 标签页搜索后打开。
2. 选中文字 → 划词翻译（免费服务无需配置）；或点工具栏翻译按钮。
3. 选中公式/区域 → 工具栏 OCR 框选 → 识别结果弹窗确认后「插入光标」。
4. 需要整篇翻译：解压 PDF2zh 便携包并在设置里选目录，然后点 PDF 顶部「整篇翻译」。
5. 想把 PDF 引文写进笔记：选中文字 → 插入引文/摘录，笔记里会出现可回跳的结构化链接。

---

## 功能详解

### PDF 阅读与标注

- 打开本地 PDF、Zotero 附件、最近打开/继续阅读；
- PDF.js 渲染，页码跳转、上一页/下一页、缩放（适应宽度/页面/自定义）、键盘快捷键；
- 全文搜索并高亮；
- 阅读位置记忆，多 PDF 同时打开（会话恢复）；
- 文本选择 + 多色高亮 + 摘录到笔记；
- 矩形选区截图嵌入笔记（可配置截图标题模板）；
- PDF++ 风格区域链接：截图 + 区域链接，点击笔记回到 PDF 原位置；
- 悬浮预览：PDF 内链、标注卡片、思源块反链；
- 标注卡片：高亮颜色、备注、翻译、跳转；
- 可选把高亮写回源 PDF（默认关闭）；
- 复制格式可配置：链接 / 嵌入 / Callout / 引用，显示文本支持标题-页码、页码、原文、Emoji、自定义模板。

### 本地 OCR（三引擎）

| 引擎 | 能力 | 默认端口 | 包 |
|---|---|---|---|
| **Texo** | 仅公式，20M 参数 ONNX，纯 CPU，最快 | 8893 | `OCR-Texo-Portable.zip` |
| **UniMERNet** | 仅公式，transformers 推理 | 8892 | `OCR-UniMERNet-Portable.zip` |
| **Pix2Text** | 公式 + 文本 + 混合 | 8891 | `OCR-Pix2Text-Portable.zip` |

- 引擎各自独立服务、独立目录与端口；指向同一目录的引擎共用一个服务进程（兼容旧版 OCR-Service-Portable）；
- 引擎卡片：启用、目录、端口、自动启动、状态、环境检测、启动/停止/重启；
- 目录自动识别：选错包时（例如把旧版 `ocr-server` 填给 Texo）会提示并阻止保存；同目录引擎自动共用端口；点「检测」会自动拉起服务并显示失败原因与服务日志；
- 公式识别按可配置优先级（默认 Texo → UniMERNet → Pix2Text）依次尝试，失败自动降级并在弹窗显示实际引擎；
- 文本/混合引擎单独指定；
- 弹窗内可直接粘贴、拖拽、选择图片重新识别；Texo 包内置 3 张示例图片；
- 结果弹窗：LaTeX 源码编辑 + KaTeX/MathLive 渲染、自动排版、复制/自动复制（10 种格式）、插入光标、追加笔记、替换选区、复制 Markdown、收藏；
- 超长公式排版：安全换行/缩进、连续 `\,` 压缩，渲染不变；公式块右键「格式化公式」；
- OCR 历史与收藏（Dock 入口）；
- 快捷键：ESC 关闭弹窗时同时收起 MathLive 虚拟键盘；截图/框选模式 ESC 退出。

### 翻译

**划词翻译**
- 免费服务：Bing Translator、MyMemory（无需 API Key）；
- 第三方服务：思源内置 AI、OpenAI 兼容接口、DeepL、Google、百度、有道、腾讯云、阿里云、Azure、彩云小译；
- 目标语言可跟随全局默认，也可单独覆盖；
- 选中自动翻译开关、最短字符、显示原文；
- 译文弹窗支持复制、写入标注、原文回跳；ESC/点击空白关闭。

**整篇 PDF 翻译**
- PDF2zh 本地服务（双语对照 / 纯译文，左右/上下对照，源语言可选）；
- Doc2X 个人账号：模型下拉实时读取 `doc2x models list`（仅当前账号可用模型）；输出可选纯译文 / 对照翻译，对照翻译再选固定排版双栏 PDF 或文档型 Markdown；支持术语表、字体策略、忽略表格/代码/图片/文献、上下文增强、保留原字色；
- Doc2X PDF→Markdown：解析模型（doc2x / mathpix 图片模型 + 官方视觉模型）与翻译模型都可配置；解析结果保存到解析库，插入前可预览并选择清洗项；
- Doc2X 解析结果管理：Dock「解析翻译」列表可筛选解析/翻译结果，右键可预览、插入、新建文档、翻译、定位原 PDF、删除；
- 解析结果翻译：右键「翻译…」弹窗可选 Doc2X 保版翻译（重新解析，提示消耗页数）或快速翻译已有 Markdown（不消耗额度，公式/表格保持原文，支持仅译文/双语）；
- 解析样式清洗：公式统一转 `$...$` / `$$...$$`、HTML 表格转 Markdown、移除 Doc2X 包装标签，插入前可逐项开关；
- 译文输出目录、译文历史、打开译文/原文/所在目录、删除/清空记录；
- 翻译期间进度 HUD 显示进度与日志，**ESC 可退出等待**。

### Zotero 与引文

- Zotero 7+ Local API，只读访问；
- 标题/作者/DOI 搜索、Collection 过滤、分页、置顶；
- 一键用模板从 Zotero 条目创建笔记；
- 内置 121 种 CSL 样式，GB/T 7714、APA、IEEE 等；
- 引文对话框搜索样式并插入，文内引文编号按顺序自动刷新；
- 参考文献块自动补齐与恢复。

### 文献矩阵

- 一个研究项目一个矩阵；
- 8 个系统列 + 12 个研究字段；
- Zotero Collection 批量导入；
- 行内编辑、筛选、排序、分组、保存视图；
- 批量编辑、行详情；
- AI 填充预览后应用；
- 导出 CSV / 导出为思源表格。

### 阅读统计与评级

- 阅读器每 10 秒给当前页记一次停留时间；窗口失焦、标签页隐藏、闲置超过阈值（默认 120 秒）自动停表；
- 派生数据：阅读进度（访问过的页数 / 总页数）、累计时长、最近阅读时间、每页停留分布；
- 状态自动判定：无记录 → 未读，进度 ≥ 阈值（默认 95%）→ 已读，其余 → 在读；
- Dock 列表保持原有四个 tab，条目内只增加一条细进度条与状态/时长文字，不额外占行；
- 评级：列表行内五星，单击打分，再点同一颗清除；右键菜单可评级或编辑简记；
- 期刊标签：设置里填 easyScholar 密钥，右键文献「获取期刊标签」，结果按刊名缓存；矩阵新增「进度 / 时长 / 最近阅读 / 标注 / 期刊标签」只读列。

### 默认笔记模板

- Better Notes 风格 `${...}`、`${{...}}$` 表达式与代码块；
- `topItem` / `Zotero.Items` 兼容层；
- 内置模板 + 模板管理器 + 导入 `.json/.html/.md/.txt`；
- 模板正文可写 HTML 或 Markdown：写入笔记前会把 `<h1>`、`<table>`、`<blockquote>`、列表等转成思源原生 Markdown 块（单列元数据表自动变成「项目 / 内容」两列表格），不会再把标签当正文；
- 目标笔记本与目录、标题 pattern（`{{year}}-{{firstAuthor}}-{{shortTitle}}`）；
- 安全刷新：只更新未编辑的模板块，保留用户编辑；
- 模板执行受信任本地 JS，请只使用可信模板。

### PDF 问答

- PDF 侧边问答面板，按 PDF/文档保存会话线程；
- 默认携带选区或当前页及前后文，可切换「问全文」（全文模式也会带上已附加的选区）；
- 选区按**会话**保存：切换会话会各自恢复自己的附加选区，不会互相串；
- 横幅如实显示本轮真正会发送的选区（页码 + 摘录）：`×` 会同时取消已存选区和当前 PDF 选区，点「定位」会在 PDF 中闪烁高亮该段原文，「固定」可让选区在本会话每轮提问都带上，默认只用于下一次提问；
- 知识范围可选「PDF 优先 + 通用知识」或「仅依据 PDF」；
- 回答中的 `[p.N]` 只有在该页确实随问题发送过、且页码在文档范围内时才生成跳转链接，其余页码单独提示「未发送的页」；
- 请求失败会在会话中标记该提问并给出「重试」，失败提问不会混入后续上下文；
- 支持附件（无法读取文本时会明确提示）、历史保留天数、每 PDF 会话数限制；
- 一键把 Q/A 插入笔记为自定义样式的块（颜色/字号/字体/圆角可调，带实时预览）。

### 研究记忆与知识图谱（0.9.99）

把阅读过的东西沉淀成可以追溯、可以审阅、可以回退的知识，而不是只留一堆摘要。

**来源关系分三档**

- **已定位摘录**：知道原文在哪个 PDF 的哪一页哪一句，但这只说明「摘录存在」，不等于「支持了某条主张」；
- **已审阅支持**：人工确认过这条摘录确实支持该主张，才算证据；
- **候选关系**：AI 自动提出，等人工审阅。支持、反驳、改进、依赖、迁移这类强关系必须给出可逐字定位的关系摘录，**不能拿两端节点各自的来源冒充关系证据**。

旧数据不会自动升级为「已证成」，升级必须有人点过。

**三类长期记忆分开**

| 类别 | 作用 |
|---|---|
| 领域认识 | 可作为证据参与问答 |
| 研究路径 | 只作导航记录（从哪个问题走到了哪里） |
| 协作偏好 / 用户决定 | 只影响工作方式，不当证据 |

检索与支持判断不使用路径或偏好；跨项目节点默认不可访问，需要显式打开。

**适用条件三态**

「未评估」（字段缺失）、「确认无条件」（空串）、「有边界」（文本）不再混同。修订候选省略条件时保留原边界；边界不同或未评估的，拒绝合并。

**公式块**

人工输入 LaTeX、变量、单位与适用条件，可关联 PDF 摘录并跳回原页。状态区分「人工转录」与「原文已核验」——只有带本项目来源且由人触发核验才标为已核验，编辑后自动回落。PDF 版本失效或待复核的公式不进入后续问答记忆。

**维护提案是结构化的**

`no_change` / `attach_source` / `revise_assertion` / `create_candidate` / `refine_condition` / `record_dispute`。补充来源只增加已定位摘录，不改正文；锁定节点不接受 AI 补证；空白、寒暄、无新增信息在调用模型前就直接返回 `no_change`。

**图谱操作**

空详情栏自动收起；滚轮缩放、拖动平移、双击节点聚焦、`0` 复位；方向键循环选中，节点带完整 aria 标签。大项目以有限概览进入，双击只展开两层关联，`Alt+←/→` 返回前进。视角（焦点、搜索、缩放、平移、选中节点）按项目保存，重开恢复。

### 数据安全与迁移

- **写入统一为事务**：弹窗编辑、项目绑定、高亮证据、会话切换、图谱增删改与撤销都走「草稿 → 校验 → 串行落盘 → 成功后才发布」。保存被拒或并发冲突时不改变当前状态，也不把高亮画成已保存。
- **来源新鲜度审计**：PDF 指纹变化、移出项目或本地 mtime 变化时，已审阅支持降为待复核、已审阅关系降为候选、公式标为待复核。页级检查还能发现「附件没变但引文已不在该页」。
- **保守迁移**：加载旧状态前写入只读快照 `knowledge-migration-backup-v1`；只补默认值与清理明显非法引用，**不删除**证据、节点、关系或撤销记录。新增结构完整性校验，候选写入若引入悬空引用会被拒绝。
- **先预演再上真机**：`npm run audit:preview` 在内存中跑迁移与页级审计，报告会降级/退役哪些记录但不写盘；`npm run rehearse:migration` 在 `backup/` 副本上验证迁移、重启读取与失败回滚，不触碰运行中的插件。

### 笔记本 AI 自动化（后台）

- 监听目标笔记本新文档，自动生成摘要并维护索引表；
- 可选首次回填已有文章；
- 模型可留空跟随思源当前 AI；
- 摘要字数上限、调试日志。

### 设置（0.9.58 重构）

- 5 个一级页：**连接与阅读 / 翻译 / OCR / AI 与自动化 / 高级**；翻译页内分「选区 / 整篇 / 服务」子 tab，OCR 页内分「引擎与服务 / 识别路由 / 行为与格式」折叠块；
- 顶部**全局搜索**：搜到设置项直接跳页并高亮；
- **即时生效**：简单项改完自动保存；引擎目录、PDF2zh 地址、Doc2X CLI 等重启类修改顶部出现提示条，点「立即应用」统一生效；
- 翻译目标语言：一处默认 + 各引擎可跟随/覆盖；
- 旧版兼容设置集中到「高级」折叠区；
- OCR 历史入口移到 Dock。

---

## 从 v0.9.56 以来的主要变化

> 完整清单见 [CHANGELOG.md](CHANGELOG.md)，发布说明见 [release-notes/v0.9.99.md](release-notes/v0.9.99.md)。

**v0.9.99 — 研究记忆可审阅，问答给出来源，数据改动可控**

- 来源关系分为「已定位摘录 / 已审阅支持 / 候选」，AI 只能提候选；强关系必须给出可逐字定位的关系摘录；
- 长期记忆按作用域拆分：领域认识可作证据，研究路径只作导航，偏好与用户决定只影响工作方式；
- 适用条件改为三态（未评估 / 确认无条件 / 有边界）；公式块区分「人工转录」与「原文已核验」；
- 问答回答分层标注来源，历史 AI 回答标记为非证据，证据不足时明确弃答；新增离线质量基线 `npm run test:quality`；
- 所有知识写入统一走事务提交；新增只读审计预览与副本迁移演练；
- 图谱支持缩放、平移、键盘操作与视角持久化，空详情栏自动收起；
- 修复：选区后悬浮工具栏不显示、重开图谱画布空白、分屏时引文写入错误文档、后台 PDF 页跳转空白。

**v0.9.96 — 文献网络、阅读统计与矩阵画廊**

- 新增**文献网络**：右键按 Connected Papers 方式展开先期/衍生工作，节点大小=被引、颜色=年份、距离=共被引；
- 新增**阅读统计**：自动记录每页停留时长，派生进度、状态、时长与最近阅读；
- 新增**矩阵画廊**：条目/笔记/标注三种卡片墙，封面、评级、简记、阅读状态一屏浏览；
- 新增评级与期刊标签（easyScholar 自备密钥），文献列表带缩略图与批量操作。

**v0.9.57–0.9.63 — OCR 与设置重构**

- OCR 从单服务升级为 **Pix2Text / UniMERNet / Texo 三引擎独立服务**，新增 Texo 与 UniMERNet/Pix2Text 独立便携包；
- OCR 结果弹窗重做为 Texo 风格（源码/渲染同屏、KaTeX/MathLive 切换、10 种复制格式、自动复制、换图重识别、示例图）；
- 新增**超长公式自动排版**与公式块右键「格式化公式」；
- 设置对话框重构：5 页结构、全局搜索、即时生效、翻译服务内嵌管理、旧兼容折叠；
- 翻译目标语言统一为「默认 + 覆盖」；
- 修复：OCR 弹窗布局跳动/双窗格、隐藏遮罩失效、ESC 不关 MathLive 键盘、整篇翻译无法取消、OCR 换图重识别走错引擎、文本结果误当公式等；
- 新增：ESC 退出截图/框选、ESC 取消整篇翻译、剪贴板图片优先换图、文本结果独立处理。

---

## 已知限制

**研究记忆（0.9.99）仍是阶段性实现**

- 真机端到端验收（T21 迁移演练、T22 P0–P11、T23 发布签字）尚未在真实 SiYuan 环境走完，本版按「可试用、可回退」发布；
- 身份召回、语义相似只用于**排序与提示**，不等于语义去重，也不会自动合并节点；
- 自动核验的原式提取、跨会话布局持久化、真正的语义去重与条件比较还未完成；
- 升级前建议先跑只读预演：`npm run audit:preview`，确认会降级/退役哪些记录再决定是否迁移。

**其他**

- 大型多行公式（`aligned` / `cases`）仍可能识别错误，需人工校对；排版只改空白不改语义，不能修复识别本身；
- Texo 只识别公式；表格/整页文字请用 Pix2Text；
- 首次启动：Texo 1–3 秒；Pix2Text 约 1–3 分钟；UniMERNet 首次推理约 2 分钟（之后常驻，单张 1–3 秒）；
- 旧 `OCR-Service-Portable` 中的 UniMERNet 受原模型包限制，建议使用独立包；
- 期刊标签依赖 easyScholar 的开放接口与用户自备密钥，接口额度与可用字段以提供方为准；未配置时该列保持空白；
- PDF2zh 依赖网络翻译服务（默认 Bing）；
- 模板执行本地 JS，只使用可信模板；
- 写回 PDF 标注会修改源文件，默认关闭。

---

## 项目结构

```text
src/
  index.ts              插件入口、命令、Dock、自动化
  ui/reader.ts          PDF 阅读器、标注、OCR、翻译、问答
  ui/dock.ts            Dock、设置入口
  ui/settings-dialog.ts 设置对话框（5 页 + 搜索 + 即时生效）
  ui/ocr-dialog.ts      OCR 结果弹窗（Texo 风格 + 自动排版）
  ui/formula-format.ts  公式块右键「格式化公式」
  ui/knowledge-dialog.ts 知识图谱弹窗（视角、审阅、公式块）
  ui/graph-dialog.ts    文献网络（Connected Papers 式探索）
  ui/reading-stats.ts   阅读统计面板
  ocr/                  OCR 客户端、引擎注册表、多服务、LaTeX→Typst、LaTeX 排版
  qa/                   问答上下文与分节、回答来源策略、研究记忆、项目检索、身份召回
  graph/                文献网络数据采集（OpenAlex / Semantic Scholar）
  matrix/               文献矩阵与画廊
  template/             笔记模板引擎
  translation/          翻译服务、PDF2zh、Doc2X、目标语言
  reading/              阅读统计、采集器、easyScholar 期刊标签
  pdf/                  PDF.js 封装
release/                便携包目录与 zip
scripts/                构建、测试、运行时裁剪、模型转换、迁移演练与质量基线
tests/                  Node 单元/DOM 测试
```

## 构建与测试

```powershell
npm run typecheck        # tsc --noEmit
npm test                 # 构建测试产物 + 跑全部单元/DOM 测试

npm run build            # 构建插件到 dist/
npm run install-plugin -- --workspace "C:\Users\Asus\SiYuan\Dataset"
```

研究记忆相关的验证工具（都只读或在副本上操作，不写运行中的数据）：

```powershell
npm run audit:preview        # 只读预演迁移与页级审计，报告会降级/退役哪些记录
npm run rehearse:migration   # 在 backup/ 副本上验证迁移、重启读取与失败回滚
npm run test:quality         # 离线问答质量基线，输出可对比 JSON
npm run test:e2e             # 真实 SiYuan 环境的端到端用例
```

当前验证结果：

```text
TypeScript：0 errors
Node tests：439 个（438 通过，1 跳过）
插件版本：0.9.99
```

## 安全边界

- 不修改原始 PDF（除用户显式开启「写回标注」）；
- 不修改 `.sy` 文件格式；
- 不打开或写入 `zotero.sqlite`，只读 Zotero Local API；
- 只使用思源公开 API；
- OCR / 翻译服务只在本机运行，不上传文件到第三方（除非你主动选择第三方翻译/翻译提供方）。

## 版本与发布

- 最新发布：https://github.com/DJYDN/siyuan-pdf-zotero/releases/latest
- 变更日志：[`CHANGELOG.md`](CHANGELOG.md)
- 版本说明：[`RELEASE_TAGS.md`](RELEASE_TAGS.md)

发布流程（推送 tag 后由 GitHub Actions 自动完成）：

1. 更新 `package.json` / `plugin.json` 版本号；
2. 在 `release-notes/v{版本}.md` 写好发布说明——workflow 会把它作为 Release 正文；
3. 先推 `main`，确认远端 commit 一致后，再打并推送 `v{版本}` tag；
4. Actions 校验版本号、跑类型检查与测试、构建，并发布 `package.zip` 为 Latest Release。

思源集市读取的是 `releases/latest/download/package.zip`，因此**只要 Latest Release 带上这个固定名字的附件，集市就会更新**（通常几分钟到几小时；想立即生效可在 设置 → 集市 手动刷新）。

## 致谢

- [SiYuan](https://b3log.org/siyuan/)
- [PDF.js](https://mozilla.github.io/pdf.js/)
- [Pix2Text](https://github.com/breezedeus/Pix2Text)
- [UniMERNet](https://github.com/opendatalab/UniMERNet)
- [Texo](https://github.com/alephpi/Texo)（AGPL-3.0，独立引擎包分发）
- [PDFMathTranslate](https://github.com/Byaidu/PDFMathTranslate)
- [citeproc-js](https://github.com/Juris-M/citeproc-js)
- [MathLive](https://mathlive.io/)
