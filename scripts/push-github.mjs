#!/usr/bin/env node
/**
 * 把本仓库推到 GitHub（创建仓库 + 上传全部文件），无需 git 凭据。
 *
 * 用法（token 只放环境变量，不写盘、不进参数列表）：
 *   $env:GH_TOKEN="ghp_xxx"; node scripts/push-github.mjs --repo videoagent-plugins --visibility public
 *
 * 已存在的仓库会跳过创建，只补传有变化的文件。
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const arg = (name, def = '') => {
  const f = process.argv.find((a) => a.startsWith(`--${name}=`))
  return f ? f.split('=').slice(1).join('=') : def
}
const repoName = arg('repo', 'videoagent-plugins')
const visibility = arg('visibility', 'public')
const branch = arg('branch', 'main')
const desc = arg('desc', 'VideoAgent 插件市场 registry：提示词包、模板、素材索引，纯数据插件')

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || ''
if (!token) {
  console.error('缺少 GH_TOKEN 环境变量')
  process.exit(1)
}

const api = async (method, url, body) => {
  const res = await fetch(url.startsWith('http') ? url : `https://api.github.com${url}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'VideoAgent-Registry-Publisher',
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { /* 非 JSON */ }
  if (!res.ok) {
    const msg = json?.message || text.slice(0, 200)
    const err = new Error(`${method} ${url} -> ${res.status} ${msg}`)
    err.status = res.status
    err.detail = json
    throw err
  }
  return json
}

const who = await api('GET', '/user')
const owner = who.login
console.log(`已认证：${owner}`)

// 1) 建仓库（已存在就复用）
let repo
try {
  repo = await api('POST', '/user/repos', {
    name: repoName,
    description: desc,
    private: visibility !== 'public',
    has_issues: true,
    has_wiki: false,
    auto_init: false
  })
  console.log(`已创建仓库：${repo.full_name}（${repo.private ? '私有' : '公开'}）`)
} catch (e) {
  if (e.status !== 422) throw e
  repo = await api('GET', `/repos/${owner}/${repoName}`)
  console.log(`仓库已存在，复用：${repo.full_name}`)
}

// 2) 收集文件（跳过 .git）
const files = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else files.push(p)
  }
}
walk(root)
console.log(`待上传 ${files.length} 个文件`)

// 3) 逐个上传（Contents API，二进制安全）
let ok = 0
let skipped = 0
for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/')
  const content = fs.readFileSync(file).toString('base64')
  const url = `/repos/${owner}/${repoName}/contents/${encodeURI(rel)}`

  let existing = null
  try {
    existing = await api('GET', `${url}?ref=${branch}`)
  } catch (e) {
    if (e.status !== 404) throw e
  }
  if (existing?.content) {
    const same = existing.content.replace(/\n/g, '') === content
    if (same) { skipped++; continue }
  }

  await api('PUT', url, {
    message: `chore: 更新 ${rel}`,
    content,
    branch,
    ...(existing?.sha ? { sha: existing.sha } : {})
  })
  ok++
  console.log(`  ↑ ${rel}`)
}

const rawBase = `https://raw.githubusercontent.com/${owner}/${repoName}/${branch}`
console.log(`\n完成：上传 ${ok} 个，跳过 ${skipped} 个（内容未变）`)
console.log(`仓库地址：${repo.html_url}`)
console.log(`registry 地址：${rawBase}/registry.json`)