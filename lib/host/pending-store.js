// dsh-archived-sessions — Host 待删除队列的持久化状态（纯 I/O，无服务状态）。
//
// WHY A SEPARATE MODULE
// index.js 只留业务编排（Remote 方法 + 删除策略 + 结果汇总）；队列状态本身是
// 一条独立的存储接缝：一个位于 $DSH_HOME 的插件自有 JSON 文件。单独成文件后，
// 队列的读写/合并/最近删除记忆可以脱离 Context 单独推理，index.js 也不必混进
// fs 调用。
//
// 为什么不用 storageDomain：该接缝要求 zod schema（DomainGlobalSpec.schema），
// 而本插件零依赖，pnpm 的隔离布局下 zod 解析不到插件真实路径；一个原子替换
// 的小文件是诚实选择，且这里只写这一件事。
//
// 状态形状：{ sessionIds: string[], recentlyDeleted: [{ id, at }] }。

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { dirname, join } from 'node:path'

// --- Pending-delete queue ----------------------------------------------------
//
// A session that is still live in the in-memory store cannot be deleted
// reliably: its persistence write chain re-creates the log on the next append,
// and on Windows the artifact the host holds open refuses removal outright. The
// policy (confirmed with the plugin owner) is therefore:
//   1. ask the OFFICIAL archive seam to stop the session's running work;
//   2. try the delete immediately;
//   3. when the log survives, record the intent here so it completes as soon as
//      the session leaves memory — at the latest on the next Host boot, where
//      nothing is live.
//
// Storage: a plugin-owned JSON file under $DSH_HOME. The storage-domain seam
// requires a zod schema (spec.d.ts: DomainGlobalSpec.schema is a ZodType) and
// this plugin ships zero dependencies; zod is not resolvable from the plugin's
// real path under pnpm's isolated layout, so a small atomically-replaced file is
// the honest choice. Nothing else is ever written there.
const PENDING_FILE = 'archived-sessions-pending-delete.json'
// How long a purged id stays remembered for resurrection detection, and how many
// ids that memory keeps (newest win).
const RECENT_TTL_MS = 24 * 60 * 60 * 1000
const RECENT_MAX = 200

function isSessionId(value) {
  return typeof value === 'string' && value !== ''
}

function pendingFilePath() {
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME !== ''
    ? process.env.DSH_HOME
    : join(os.homedir(), '.dsh')
  return join(home, PENDING_FILE)
}

export async function readPendingState() {
  try {
    const parsed = JSON.parse(await readFile(pendingFilePath(), 'utf8'))
    return {
      sessionIds: Array.isArray(parsed && parsed.sessionIds)
        ? parsed.sessionIds.filter(isSessionId)
        : [],
      recentlyDeleted: Array.isArray(parsed && parsed.recentlyDeleted)
        ? parsed.recentlyDeleted.filter((entry) => entry && isSessionId(entry.id) && typeof entry.at === 'number')
        : [],
    }
  } catch {
    // Absent or unreadable: an empty state is the safe default.
    return { sessionIds: [], recentlyDeleted: [] }
  }
}

async function writePendingState(state) {
  const file = pendingFilePath()
  const tmp = file + '.tmp'
  await mkdir(dirname(file), { recursive: true })
  await writeFile(tmp, JSON.stringify({
    sessionIds: state.sessionIds,
    recentlyDeleted: state.recentlyDeleted,
    updatedAt: Date.now(),
  }, null, 2), 'utf8')
  await rename(tmp, file) // atomic replace: a crash never truncates the queue
}

export async function readPendingIds() {
  return (await readPendingState()).sessionIds
}

export async function enqueuePending(ids) {
  const wanted = (Array.isArray(ids) ? ids : [ids]).filter(isSessionId)
  if (wanted.length === 0) return []
  const state = await readPendingState()
  const merged = state.sessionIds.slice()
  for (const id of wanted) if (!merged.includes(id)) merged.push(id)
  if (merged.length !== state.sessionIds.length) {
    await writePendingState({ sessionIds: merged, recentlyDeleted: state.recentlyDeleted })
  }
  return merged
}

export async function dequeuePending(ids) {
  const done = new Set((Array.isArray(ids) ? ids : [ids]).filter(isSessionId))
  if (done.size === 0) return []
  const state = await readPendingState()
  const kept = state.sessionIds.filter((id) => !done.has(id))
  if (kept.length !== state.sessionIds.length) {
    await writePendingState({ sessionIds: kept, recentlyDeleted: state.recentlyDeleted })
  }
  return kept
}

// Remember what was purged. A session that resumes in the same breath as its
// deletion can re-create the very log we removed; because its workspace
// accounting is already gone, that log shows up in the sidebar as an ungrouped,
// data-missing row. Recording the ids lets the drain notice the resurrection and
// re-queue it (the drain still waits for the session to leave memory, so this
// cannot loop against a live writer).
export async function markRecentlyDeleted(ids) {
  const wanted = (Array.isArray(ids) ? ids : [ids]).filter(isSessionId)
  if (wanted.length === 0) return
  const state = await readPendingState()
  const now = Date.now()
  const cutoff = now - RECENT_TTL_MS
  const kept = state.recentlyDeleted.filter((entry) => entry.at >= cutoff)
  for (const id of wanted) if (!kept.some((entry) => entry.id === id)) kept.push({ id, at: now })
  await writePendingState({ sessionIds: state.sessionIds, recentlyDeleted: kept.slice(-RECENT_MAX) })
}
