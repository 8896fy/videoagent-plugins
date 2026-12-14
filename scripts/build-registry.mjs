#!/usr/bin/env node
/**
 * 打包插件 → 生成 dist/*.zip 与 registry.json
 *
 * 用法：
 *   node scripts/build-registry.mjs
 *   node scripts/build-registry.mjs --base https://raw.githubusercontent.com/<user>/<repo>/main/dist/
 *
 * 默认 base 为空，zip 地址写成相对路径 "dist/xxx.zip"，
 * VideoAgent 会按「相对 registry 地址」解析，所以仓库推到任何地方都不用改清单。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const pluginsDir = path.join(root, 'plugins')
const distDir = path.join(root, 'dist')

const baseArg = process.argv.find((a) => a.startsWith('--base=')) || ''
const base = (baseArg.split('=')[1] || '').trim()

if (!fs.existsSync(pluginsDir)) {
  console.error('找不到 plugins 目录')
  process.exit(1)
}
fs.mkdirSync(distDir, { recursive: true })

const zipDir = (src, dest) => {
  fs.rmSync(dest, { force: true })
  if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${src}\\*' -DestinationPath '${dest}' -Force`])
  } else {
    execFileSync('zip', ['-qr', dest, '.'], { cwd: src })
  }
}

const entries = []
for (const id of fs.readdirSync(pluginsDir)) {
  const dir = path.join(pluginsDir, id)
  if (!fs.statSync(dir).isDirectory()) continue
  const metaFile = path.join(dir, 'plugin.json')
  if (!fs.existsSync(metaFile)) {
    console.warn(`跳过 ${id}：缺少 plugin.json`)
    continue
  }
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
  if (!meta.id || !meta.version) {
    console.warn(`跳过 ${id}：plugin.json 缺 id 或 version`)
    continue
  }

  // 去掉 zip 里不需要的东西（本地草稿）
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), `va-pack-${id}-`))
  const stagePkg = path.join(stage, id)
  fs.cpSync(dir, stagePkg, { recursive: true, filter: (s) => !/\.(log|tmp)$/.test(s) })

  const zipName = `${meta.id}-${meta.version}.zip`
  const zipPath = path.join(distDir, zipName)
  zipDir(stagePkg, zipPath)
  fs.rmSync(stage, { recursive: true, force: true })

  const buf = fs.readFileSync(zipPath)
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex')

  entries.push({
    id: String(meta.id),
    name: String(meta.name || meta.id),
    version: String(meta.version),
    description: String(meta.description || ''),
    author: String(meta.author || ''),
    homepage: String(meta.homepage || ''),
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    type: String(meta.type || ''),
    zip: `${base ? base.replace(/\/?$/, '/') : ''}dist/${zipName}`,
    sha256,
    size: buf.length
  })
  console.log(`打包 ${meta.id}@${meta.version} → dist/${zipName} (${(buf.length / 1024).toFixed(1)} KB)`)
}

entries.sort((a, b) => a.id.localeCompare(b.id))
const registry = {
  schema: 1,
  updated_at: new Date().toISOString(),
  note: 'VideoAgent 插件市场清单。安装只解压数据文件，不执行脚本。',
  plugins: entries
}
fs.writeFileSync(path.join(root, 'registry.json'), JSON.stringify(registry, null, 2) + '\n')
console.log(`\nregistry.json 已更新，共 ${entries.length} 个插件`)

// 工作流：单独出一份索引，VideoAgent「创作工作流 → 导入工作流」直接填 raw 地址即可
const wfDir = path.join(root, 'workflows')
if (fs.existsSync(wfDir)) {
  const wfs = []
  for (const f of fs.readdirSync(wfDir)) {
    if (!f.endsWith('.json') || f === 'index.json') continue
    const file = path.join(wfDir, f)
    try {
      const t = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!t.id) {
        console.warn(`跳过 workflows/${f}：缺少 id`)
        continue
      }
      wfs.push({
        id: String(t.id),
        name: String(t.name || t.id),
        version: String(t.version || '1.0.0'),
        tagline: String(t.tagline || ''),
        steps: Array.isArray(t.steps) ? t.steps.length : 0,
        file: `${base ? base.replace(/\/?$/, '/') : ''}workflows/${f}`
      })
    } catch (e) {
      console.warn(`跳过 workflows/${f}：JSON 解析失败 (${e.message})`)
    }
  }
  wfs.sort((a, b) => a.id.localeCompare(b.id))
  fs.writeFileSync(
    path.join(wfDir, 'index.json'),
    JSON.stringify({ schema: 1, updated_at: new Date().toISOString(), note: 'VideoAgent 工作流清单，file 字段里的地址可直接粘进「导入工作流」。', workflows: wfs }, null, 2) + '\n'
  )
  console.log(`workflows/index.json 已更新，共 ${wfs.length} 个工作流`)
}
if (!base) console.log('zip 与工作流使用相对地址（相对本仓库根目录），可直接推到任意静态托管')