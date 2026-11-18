// dsh-archived-sessions — Host 待删除队列的排水（drain）与 drained-id 账本。
//
// WHY A SEPARATE MODULE
// 排水是“尽力而为”的后台任务：每次 list() 顺带触发、绝不 await；完成/失败的
// id 通过账本报告给下一次 list()，客户端据此刷新侧栏基线（否则已删会话会以
// 未分组幽灵行回魂）。这条链路——队列状态 → 复核 → 清理 → 账本——自成一个
// 模块，index.js 的 list() 只读账本。

import { buildById, loadSnapshots, probeLogState } from '../logs.js'
import { purgeLogs, purgeRecords } from './deletion.js'
import { dequeuePending, enqueuePending, markRecentlyDeleted, readPendingState } from './pending-store.js'

// Ids the queue has actually completed since the last listing.
//
// The drain is fired WITHOUT awaiting (a listing must never wait on queue I/O),
// so its outcome is reported to the NEXT listing instead: the client uses it to
// refresh the sidebar's session store. Without that refresh the browser keeps
// rendering rows the Host no longer lists — and because the completed deletion
// also drops the archive entry, those stale rows become VISIBLE again as
// ungrouped, logless ghosts (the reported "删掉的会话跑到未分组" symptom).
const DRAINED_LEDGER_MAX = 200
let drainedSinceLastList = []

function rememberDrained(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return
  for (const id of ids) if (!drainedSinceLastList.includes(id)) drainedSinceLastList.push(id)
  if (drainedSinceLastList.length > DRAINED_LEDGER_MAX) {
    drainedSinceLastList = drainedSinceLastList.slice(-DRAINED_LEDGER_MAX)
  }
}

export function takeDrained() {
  const ids = drainedSinceLastList
  drainedSinceLastList = []
  return ids
}

// Try to finish queued deletions. Safe to call at any time: every entry is
// re-validated (the session must have left the in-memory store) before anything
// is removed, so a session the user resumed is simply left queued. Never throws;
// one drain runs at a time.
let drainRunning = false
export async function drainPending(ctx) {
  if (drainRunning) return { drained: [], remaining: [] }
  drainRunning = true
  try {
    const state = await readPendingState()
    const loaded = await loadSnapshots(ctx)
    // Without a listing there is no way to tell a deleted log from a readable one
    // the medium failed to report; touching nothing keeps the queue intact and
    // the records consistent. The next sweep retries.
    if (!loaded.ok) return { drained: [], remaining: state.sessionIds }
    const bySnap = buildById(loaded.snapshots)
    // Self-heal: a log we already purged — and whose workspace accounting we
    // already removed — that exists AGAIN means its session wrote after the
    // removal. Re-queue it instead of leaving it as an ungrouped, data-missing
    // row. The drain still waits for the session to leave memory, so this can
    // never fight a live writer.
    const resurrected = state.recentlyDeleted
      .map((entry) => entry.id)
      .filter((id) => bySnap.has(id) && !state.sessionIds.includes(id))
    const ids = resurrected.length > 0 ? await enqueuePending(resurrected) : state.sessionIds
    if (ids.length === 0) return { drained: [], remaining: [] }
    const sessions = ctx.get('sessions')
    const drained = []
    const remaining = []
    for (const id of ids) {
      if (sessions && sessions.get(id) !== undefined) {
        remaining.push(id)
        continue
      }
      try {
        let snap = bySnap.get(id)
        if (!snap) {
          // The listing omits what it cannot interpret, so a queued id without a
          // snapshot must be probed before its records are dropped: anything but
          // positive evidence of absence means the log may still own its workspace
          // accounting, and purging the records would orphan it.
          const probe = await probeLogState(ctx.get('sessionPersistence'), id)
          if (probe.state !== 'missing') {
            remaining.push(id)
            continue
          }
        }
        if (snap) await purgeLogs(ctx, [snap])
        await purgeRecords(ctx, [id])
        await markRecentlyDeleted([id])
        drained.push(id)
      } catch {
        remaining.push(id) // still locked, unreadable or re-listed: retry on the next sweep
      }
    }
    if (drained.length > 0) {
      await dequeuePending(drained)
      rememberDrained(drained)
    }
    return { drained, remaining }
  } catch {
    return { drained: [], remaining: [] }
  } finally {
    drainRunning = false
  }
}

/** 清空 drained-id 账本（fiber dispose：旧 context 的结果不得泄漏给新实例）。 */
export function resetDrainedLedger() {
  drainedSinceLastList = []
}
