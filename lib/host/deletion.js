// dsh-archived-sessions — Host 删除路径（日志目录 + 记录）。
//
// WHY A SEPARATE MODULE
// 删除分两步且顺序不可交换：先删日志目录并用一次新的列表复核“确实没了”，再
// 摘工作区归属与归档项；任何一步失败都必须在触碰记录之前抛错，否则会话会以
// “无归属幽灵”的形态回到侧栏。这里集中这两步、级联模式下“挑哪些子会话”的
// 装配，以及按产品分类切分子树；index.js 的方法只负责校验、确认与结果汇总。

import { readdir } from 'node:fs/promises'
import { basename } from 'node:path'

import { classifyChild, shouldDeleteChild } from '../plan.js'
import { isGenerationFile, loadSnapshots, resolveSessionDir, subtreeOf } from '../logs.js'
import { unarchive } from './archive.js'
import { forgetCount } from './count-cache.js'

// Delete one session's own log directory after re-verifying the derived path.
// Shared by the target session and, in cascade mode, every descendant. Durable
// records are the caller's job; verification is a single pass at the end.
async function removeLogDirectory(persistence, shell, snap) {
  const sessionId = snap.header.id
  if (!shell) throw new Error('文件删除服务不可用，已取消删除')
  if (!persistence) throw new Error('会话存储服务不可用，已取消删除')
  const dir = await resolveSessionDir(persistence, sessionId)
  if (dir === null || dir === '') throw new Error('无法定位会话日志文件，已取消删除：' + sessionId)
  // `basename(dir) === sessionId` holds because encodeSegment is the identity for
  // every DSH-minted id; an id containing `~` or another unsafe unit would appear
  // as ~XXXX here and is REFUSED by design (encodeSegment is not exported).
  if (basename(dir) !== sessionId) throw new Error('日志文件路径校验失败，已取消删除：' + sessionId)
  // Accept every canonical generation filename (`session.jsonl[.zstd]`,
  // `session.vN.jsonl[.zstd]`) and require one to exist before shelling out.
  let artifactNames = []
  try {
    artifactNames = await readdir(dir)
  } catch (error) {
    artifactNames = []
  }
  if (!artifactNames.some(isGenerationFile)) {
    throw new Error('日志文件路径校验失败，已取消删除：' + sessionId)
  }
  // Platform-appropriate removal command (Windows PowerShell / POSIX rm).
  let command
  if (process.platform === 'win32') {
    command = "Remove-Item -LiteralPath '" + dir.replace(/'/g, "''") + "' -Recurse -Force"
  } else {
    command = "rm -rf -- '" + dir.replace(/'/g, "'\\''") + "'"
  }
  let spec
  try {
    spec = shell.resolve({ command, sandboxPolicy: { mode: 'danger-full-access' } })
  } catch (error) {
    throw new Error('无法发起文件删除命令：' + String((error && error.message) || error))
  }
  try {
    // `shell.execute(spec)` is the ONLY name this seam has: the abstract
    // ShellExecutor and all four executors expose `execute` and never `run`.
    // There is also no `foreground` flag on ShellExecSpec — "foreground" means
    // AWAITING the returned ShellExecution's `result()` METHOD, which resolves
    // (rather than rejects) on timeout/abort with exitCode null.
    const execution = await shell.execute(spec)
    const result = await execution.result()
    if (result && result.exitCode !== 0 && result.exitCode !== null) {
      throw new Error('删除日志文件失败（退出码 ' + result.exitCode + '）')
    }
    // A timed-out or aborted run RESOLVES with exitCode null (only infrastructure
    // failures reject), so the check above cannot see it — report it instead of
    // treating a delete that never ran as successful.
    if (result && (result.timedOut === true || result.aborted === true)) {
      throw new Error(
        '删除日志文件超时或被中断（timedOut=' + String(result.timedOut) +
        '，aborted=' + String(result.aborted) + '）'
      )
    }
  } catch (error) {
    throw new Error('删除日志文件失败：' + String((error && error.message) || error))
  }
  return dir
}

// Split one session's descendant tree by product classification. Live branches
// are reported separately: they are skipped in every mode (their log would be
// re-created, or is locked while the host holds it).
export function splitDescendants(snapshots, rootId, isLive) {
  const tree = subtreeOf(snapshots, rootId, isLive)
  const internal = []
  const forks = []
  for (const snap of tree.deletable) {
    if (classifyChild(snap.header) === 'fork') forks.push(snap)
    else internal.push(snap)
  }
  return { internal, forks, live: tree.blocked }
}

// Remove the log directories of the given snapshots (leaf-first order is the
// caller's job) and verify with a fresh listing that every one is really gone.
// Throws before any durable record is touched, so a session can never resurface
// as an ungrouped phantom.
export async function purgeLogs(ctx, snaps) {
  const persistence = ctx.get('sessionPersistence')
  const shell = ctx.get('shell')
  for (const snap of snaps) await removeLogDirectory(persistence, shell, snap)
  if (snaps.length === 0) return []
  const after = await loadSnapshots(ctx)
  if (!after.ok) throw new Error('无法确认日志文件是否已删除，已中止删除')
  const ids = snaps.map((snap) => snap.header.id)
  const survivors = ids.filter((id) => after.snapshots.some((entry) => entry.header.id === id))
  if (survivors.length > 0) {
    throw new Error('日志文件删除后仍存在，已中止：' + survivors.join('、'))
  }
  return ids
}

// Drop workspace accounting and the archive-set entry for ids whose logs are
// already gone, then clear their cached counts.
//
// EVERY owner loses its slot, not just the first one found: the registry is the
// authority for grouping, and a second accounting slot left behind re-surfaces
// the session on the next grouping snapshot (the sidebar's ungrouped bucket).
export async function purgeRecords(ctx, ids) {
  const registry = ctx.get('workspaceRegistry')
  for (const id of ids) {
    for (const workspace of registry.list()) {
      if (!Array.isArray(workspace.sessionIds) || !workspace.sessionIds.includes(id)) continue
      await workspace.detachSession(id)
    }
  }
  for (const id of ids) await unarchive(ctx, id)
  // 记录已被清理，连带丢掉消息数缓存与在飞标记（见 host/count-cache.js）。
  for (const id of ids) forgetCount(id)
}

/** Children removed for one cascade mode, per the shared policy function. */
export function cascadeChildrenOf(split, mode) {
  return split.internal
    .concat(split.forks)
    .filter((snap) => shouldDeleteChild(classifyChild(snap.header), mode))
}
