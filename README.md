# 日语学习软件（Japanese Learning App）

一个覆盖 JLPT **N5–N1** 的日语学习应用：**1596 个核心词汇 + 174 条语法**，带翻面卡片、测验、间隔重复复习和预录日语发音。界面为中文，手机优先设计，深色/浅色模式跟随系统。

**在线使用**：https://liangpi1.github.io/japanese-learning-app/

## 功能

- **单词学习**：按等级（N5–N1）切换的翻面单词卡，正面是单词+读音，背面是中文释义、词性、例句及翻译；自评「认识 / 模糊 / 不认识」。
- **语法学习**：174 条语法点（每级 30–36 条），含形式、中文意思、接续方式、例句翻译；卡片自评 + 填空测验。
- **间隔重复复习**：简化版 SM-2 算法排期（不认识 10 分钟后再来，认识按 1 天 → 3 天 → 乘以难度系数递增，间隔 ≥14 天标记为「已掌握」），单词和语法共用同一套排期逻辑；到期内容汇总在「复习」页并显示角标数量。
- **测验**：看词选义、听音选词两种单词题型，答题结果计入每个词的对错统计。
- **词库浏览**：按等级搜索、按状态（未学 / 学习中 / 已掌握）筛选，展开查看详情，可一键清空全部进度。
- **学习统计**：今日学习/复习/答题数、连续学习天数（streak）、每级已学进度。
- **发音**：每个词的读音、每条例句都有预录音频（共 3307 条），不依赖设备自带的日语 TTS 语音包；音频文件不进仓库，本地生成方法见下文。

## 内容规模

| 等级 | 词汇 | 语法 |
| --- | ---: | ---: |
| N5 | 198 | 30 |
| N4 | 222 | 36 |
| N3 | 377 | 36 |
| N2 | 461 | 36 |
| N1 | 338 | 36 |
| **合计** | **1596** | **174** |

每个词条包含：单词、读音（假名）、中文释义、词性、例句、例句翻译。词库数据在 `client/src/vocab.ts`（N5、N4）和 `vocab-n3.ts` / `vocab-n2.ts` / `vocab-n1.ts`，语法数据在 `client/src/grammar.ts`，都是普通 TypeScript 数组，加词改词直接编辑即可（加完记得重新生成音频）。

## 技术栈

- **前端**：React 19 + TypeScript + Tailwind CSS v4，TanStack Query 管理数据状态，Lucide 图标，Vite 构建。
- **后端/数据层（原始版）**：类型化 server actions（`server/src/actions.ts`，Zod 校验入参）+ Drizzle ORM + SQLite（`server/src/schema.ts`、`drizzle/` 迁移）。三张表：`progress`（单词进度与 SM-2 排期）、`grammar_progress`（语法进度）、`activity`（每日学习量，驱动 streak）。
- **本仓库的独立运行版**：原始应用运行在 Muse Space 运行时上，其 SDK 未发布到 npm。为方便克隆后直接运行，`client/src/api.ts` 提供了一个接口完全相同、SM-2 逻辑逐行一致的本地实现，进度保存在浏览器 `localStorage`；`server/` 与 `drizzle/` 保留原始后端代码作为参考，若要部署多端同步的版本，把 `api.ts` 换成调用自己 API 的 fetch 客户端即可，界面代码不用改。

## 本地运行

需要 Node.js 18+（或 Bun）。

```bash
npm install
npm run dev        # 开发服务器，浏览器打开终端里显示的地址
npm run build      # 类型检查 + 生产构建，产物在 dist/
npm run preview    # 预览生产构建
npm run typecheck  # 只做 TypeScript 类型检查
```

克隆下来直接运行即可学单词、语法、测验和复习；唯一缺的是发音音频（见下节），点发音按钮会提示音频缺失，不会报错崩溃。

## 发音音频（预录文件，不进仓库）

原始应用的发音是构建时预录的 MP3：每个唯一读音/例句一条，共 **3307 个文件、约 32 MB**，按文本精确映射（`client/src/audio-assets.ts`）。二进制文件不适合进 git 仓库，所以本仓库只保留映射文件的占位版本和生成脚本，`.gitignore` 也忽略了 `client/src/assets/audio/*.mp3`。

本地重新生成全部音频：

```bash
pip install edge-tts        # 微软在线 TTS 的命令行工具，需要联网
npm run generate-audio      # 合成全部缺失音频并重写 audio-assets.ts 映射
```

脚本（`scripts/generate-audio.mjs`）会从词库/语法数据里收集全部 3307 条待读文本，逐条合成到 `client/src/assets/audio/`（文件名是文本的 SHA-256 前 12 位，稳定不变），已存在的文件自动跳过，最后重写 `audio-assets.ts`。常用参数：

```bash
node scripts/generate-audio.mjs --dry-run    # 只统计数量，不生成
node scripts/generate-audio.mjs --limit 20   # 先试生成 20 条听听效果
node scripts/generate-audio.mjs --map-only   # 只根据已有 MP3 重建映射文件
EDGE_TTS_VOICE=ja-JP-KeitaNeural npm run generate-audio   # 换男声
```

注意：生成后的 `audio-assets.ts` 引用了被 gitignore 的 MP3，**不要把它单独提交**——克隆者会缺文件导致构建失败。提交前把它还原成占位版本（`git checkout -- client/src/audio-assets.ts`）。想换其他 TTS 服务也可以，只需改脚本里的 `synthesize()`：输入日语文本、输出 MP3 文件即可。

## 目录结构

```
japanese-learning-app/
├── client/
│   ├── index.html              # 入口页面
│   └── src/
│       ├── App.tsx             # 全部界面：学习/语法/复习/测验/词库五页
│       ├── api.ts              # 数据层（独立版：localStorage 实现）
│       ├── audio.tsx           # 发音播放器与发音按钮
│       ├── audio-assets.ts     # 文本 → 音频文件映射（占位版，脚本生成）
│       ├── vocab.ts            # N5、N4 词库 + 词库类型与汇总
│       ├── vocab-n3.ts         # N3 词库
│       ├── vocab-n2.ts         # N2 词库
│       ├── vocab-n1.ts         # N1 词库
│       ├── grammar.ts          # N5–N1 语法（174 条）
│       ├── theme.css           # Tailwind 主题与翻面卡片样式
│       ├── main.tsx            # React 入口
│       └── assets/audio/       # 预录 MP3 放这里（gitignore，本地生成）
├── server/src/
│   ├── actions.ts              # 原始版后端 actions（进度/测验/复习排期）
│   └── schema.ts               # Drizzle 表结构
├── drizzle/                    # SQLite 迁移 SQL
├── scripts/
│   └── generate-audio.mjs      # 重新生成全部发音音频
├── vite.config.ts
├── tsconfig.base.json
└── package.json
```

## 说明

- 本项目最初作为 Muse 的 Space 应用开发，导出到 GitHub 时只做了为独立运行必需的最小适配（数据层本地实现、音频占位、Vite 配置），词库、语法、界面与排期逻辑与线上版一致。
- 学习进度在独立版里保存在浏览器本地，换浏览器/清缓存会丢失；原始版进度存在服务端 SQLite。
- 词库与语法为 JLPT 核心高频内容的人工整理，释义和例句以学习参考为准。
