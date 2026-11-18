// dsh-archived-sessions — Host 归档集合写入与“停止运行中工作”请求。
//
// WHY A SEPARATE MODULE
// 归档集合住在 workspace 存储域（version 2）的 archivedSessionIds 字段里：写入
// 必须原地改同一个 state 对象（registry 缓存的就是它），并在持久化失败时回滚。
// “写入归档集合”与官方 archiveSession(stopActivity) 接缝的绕行（必须先
// unarchive 再 re-archive，否则停止请求根本不会派发）是同一组接缝事实，放在
// 一起才不会和 Remote 方法里的业务流程互相缠绕。

// Display label for an archived id with no log behind it. The Host owns this
// string: `list()` reports it as `staleLabel` and the delete gate accepts it, so
// the client renders the Host's wording instead of keeping a second copy in
// sync. `displayedTitle` still covers any client that shows different text.
export const STALE_ROW_LABEL = '日志已不存在（归档记录失效）'

// Remove one id from the archive set. The state object is mutated in place
// so the registry's cached copy stays coherent; a failed durable write
// rolls the in-memory mutation back.
export async function unarchive(ctx, sessionId) {
  const storageDomain = ctx.get('storageDomain')
  const domain = storageDomain ? storageDomain.get('workspace') : undefined
  if (!domain) throw new Error('workspace 存储域不可用')
  const state = domain.global.get()
  const archived = state && Array.isArray(state.archivedSessionIds) ? state.archivedSessionIds : []
  if (!archived.includes(sessionId)) return
  const original = state.archivedSessionIds
  state.archivedSessionIds = archived.filter((id) => id !== sessionId)
  try {
    await domain.global.set(state)
  } catch (error) {
    state.archivedSessionIds = original
    throw error
  }
}

// Re-add one id to the archive set through the same storage-domain path.
// Only used as the compensating write of requestStopActivity: that helper has
// to unarchive first (the official archive seam early-returns for an archived
// id), and if the re-archive then fails the session must not stay visible in
// the sidebar as if it had been restored.
async function archiveRecord(ctx, sessionId) {
  const storageDomain = ctx.get('storageDomain')
  const domain = storageDomain ? storageDomain.get('workspace') : undefined
  if (!domain) throw new Error('workspace 存储域不可用')
  const state = domain.global.get()
  const archived = state && Array.isArray(state.archivedSessionIds) ? state.archivedSessionIds : []
  if (archived.includes(sessionId)) return
  const original = state.archivedSessionIds
  state.archivedSessionIds = archived.concat([sessionId])
  try {
    await domain.global.set(state)
  } catch (error) {
    state.archivedSessionIds = original
    throw error
  }
}

// Ask the OFFICIAL archive seam to stop a session's running work (its turn,
// subagent descendants, owned background jobs, active schedules).
//
// The seam's `archiveSession(id, { stopActivity: true })` resolves WITHOUT
// writing, asking or stopping when the id is already in the archive set, and
// every session this plugin deletes is archived — so a direct call is a no-op.
// `unarchiveSession(id)` is the official public counterpart that removes the
// entry; re-archiving with the option then writes the entry back and dispatches
// `workspace/session-stop`. (0.2.0-rc.2 and 0.2.1-rc.1 both expose both methods;
// see the README's seam section.) The id is briefly outside the archive set
// between the two durable writes, so a sidebar render in that window can flash
// the row; the re-archive follows immediately.
//
// A failure is RETURNED (not thrown): the delete that follows may fail for a
// reason the user needs to see, and a version without the seam must still
// report why the stop could not be requested. If the re-archive fails after the
// unarchive succeeded, the compensating write restores the archive entry; the
// returned text then names that failure so the caller can surface it.
export async function requestStopActivity(ctx, sessionId) {
  const registry = ctx.get('workspaceRegistry')
  if (!registry || typeof registry.archiveSession !== 'function') {
    return '当前 dsh 版本没有 archiveSession(stopActivity) 接缝，无法请求停止其运行中的工作'
  }
  if (typeof registry.unarchiveSession !== 'function') {
    return '当前 dsh 版本没有 unarchiveSession 接缝，无法先解除归档再请求停止其运行中的工作'
  }
  try {
    await registry.unarchiveSession(sessionId)
  } catch (error) {
    return '无法先解除归档以请求停止：' + String((error && error.message) || error)
  }
  try {
    await registry.archiveSession(sessionId, { stopActivity: true })
    return null
  } catch (error) {
    try {
      await archiveRecord(ctx, sessionId)
    } catch {
      /* the returned error already explains the stop failure; the archive entry
         is the caller's to re-check (deleteSession/deleteSessions only queue the
         delete here, and the next listing shows the real archive state). */
    }
    return String((error && error.message) || error)
  }
}
