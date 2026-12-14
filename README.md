# VideoAgent 插件市场 registry

给 [VideoAgent](https://github.com/) 用的插件清单仓库。VideoAgent 里打开「插件市场」，把这个仓库的 `registry.json` raw 地址填进去，就能浏览和安装下面的插件。

插件是**纯数据包**：提示词、模板、素材索引。不含可执行代码，安装过程只做下载、sha256 校验、解压，不会运行任何脚本。

## 装法

在 VideoAgent「插件市场」里填：

```
https://raw.githubusercontent.com/<你的用户名>/videoagent-plugins/main/registry.json
```

然后点「保存并刷新」，列表里点「安装」即可。装好的插件在本地工作区 `plugins/<id>/`。

## 当前插件

| id | 名称 | 说明 |
| --- | --- | --- |
| `guofeng-shots` | 国风分镜与运镜提示词 | 24 条古风分镜，按情绪分 4 组，可直接粘进镜头配置 |
| `seedance-recipes` | Seedance 图生视频配方 | 运镜强度分级、表情起势-峰值-回落曲线、10 秒切片节奏 |
| `douyin-copy` | 抖音标题与话题模板 | 按赛道分组的标题公式与话题搭配，带避坑 |

## 工作流（可直接导入应用）

除了插件，仓库还带几条 VideoAgent 原创工作流，走的是应用里的「创作工作流 → 导入工作流」，不需要装插件：

| id | 名称 | 步骤 | 说明 |
| --- | --- | --- | --- |
| `wf_guofeng_shots` | 国风分镜流水线 | 5 | 定妆卡 → 节拍 → 分镜表 → 执行单 → 落成项目 |
| `wf_guofeng_music` | 国风音乐短片 | 5 | 情绪曲线 → 时间轴 → 镜头排布 → 执行单 → 落成项目 |
| `wf_douyin_hook` | 抖音前 3 秒钩子 | 4 | 诊断 → 三版开头 → 扩写 → 发布物料 |

导入方式：打开某条工作流的 raw 地址，粘进「导入工作流」的「模板地址」框，例如：

```
https://raw.githubusercontent.com/8896fy/videoagent-plugins/main/workflows/wf_guofeng_shots.json
```

清单在 `workflows/index.json`，`node scripts/build-registry.mjs` 会一起更新它。

### 工作流文件格式

```json
{
  "id": "wf_my_flow",
  "name": "我的工作流",
  "tagline": "一句话说明",
  "fields": [{ "key": "theme", "label": "主题", "kind": "textarea", "required": true }],
  "steps": [
    { "key": "outline", "title": "大纲", "kind": "llm", "instruction": "根据主题写 5 个镜头", "outputLabel": "大纲" }
  ]
}
```

- 必填：`id`、`name`、`steps`；每步要有 `key`、`title`、`instruction`
- `kind` 只有 `llm`（调文本模型）和 `bundle`（汇总并创建项目）
- 步骤最多 12 个，输入项最多 12 个；`id` 不能与内置工作流重名
- 想让 `bundle` 步骤能解析出镜头，上游步骤要按 `## 镜头 1` + `提示词：` / `台词：` / `时长：` 的格式输出
- 外部模板不会引用本地 skill 文件，导入时 `skillRefs` 会被清空（安全考虑）

## 目录结构

```
registry.json           # 清单，由脚本生成，不要手改
plugins/<id>/           # 插件源文件（plugin.json + 内容）
dist/<id>-<ver>.zip     # 打包产物，清单里的 zip 指向这里
scripts/build-registry.mjs
```

## 加一个插件

1. 在 `plugins/` 下建目录，写 `plugin.json`：

```json
{
  "id": "my-pack",
  "name": "我的提示词包",
  "version": "1.0.0",
  "description": "一句话说明",
  "author": "you",
  "tags": ["prompt"],
  "type": "prompt-pack",
  "entry": "prompts/main.json"
}
```

2. 放内容文件（JSON / Markdown / 图片都行）。
3. 跑 `node scripts/build-registry.mjs`，会自动打包、算 sha256、重写 `registry.json`。
4. 提交并推送，VideoAgent 里刷新即可看到新版本。

## 关于 zip 地址

清单里的 `zip` 默认写成相对路径 `dist/xxx.zip`。VideoAgent 会按「相对 registry 地址」解析，所以仓库推到哪里（GitHub raw、自己的站点、本地静态服务）都不用改清单。

如果要把 zip 放到 CDN，用 `node scripts/build-registry.mjs --base=https://cdn.example.com/videoagent/` 覆盖。

## 本地预览

想装在自己机器上测试，起一个静态服务指向仓库根目录即可：

```powershell
cd D:\videoagent-plugins
node -e "require('http').createServer((q,s)=>{const fs=require('fs'),p=require('path');const f=p.join(process.cwd(),decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return s.writeHead(404).end();s.writeHead(200).end(fs.readFileSync(f))}).listen(8099)"
```

然后在插件市场里填 `http://127.0.0.1:8099/registry.json`。

## 安全边界

- 单包上限 50MB，解压时跳过绝对路径和 `..` 穿越条目。
- 清单里带 `sha256` 就会强校验，内容被改动直接拒绝安装。
- 不要在这个仓库里放 API Key、模型权重、字体等大文件。