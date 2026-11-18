// dsh-archived-sessions — Host 消息数缓存与并发计数队列。
//
// WHY A SEPARATE MODULE
// 列表页的消息数是慢数据：必须读一条日志才算得出来，所以 list() 先返回缓存值
// 或“统计中”标记，后台按固定并发补齐。缓存以日志 revision 为键并做 LRU，
// 队列 / 在飞集合 / 运行计数与它同生共死，因此三者住在一个模块里，并由
// resetCounts() 统一清理（fiber dispose 时调用，避免旧 context 的任务继续泵
// 新队列）。

const CONCURRENCY = 2

// Per-session message-count cache keyed by the log revision token. It is an LRU
// bounded by COUNT_CACHE_MAX: a long-lived host that archives many sessions must
// not grow the map forever (restore() and purgeRecords() also drop entries).
const COUNT_CACHE_MAX = 500
const countCache = new Map()
const countQueue = []
const countInflight = new Set()
let countRunning = 0

function rememberCount(sessionId, entry) {
  countCache.delete(sessionId)
  countCache.set(sessionId, entry)
  while (countCache.size > COUNT_CACHE_MAX) {
    const oldest = countCache.keys().next().value
    if (oldest === undefined) break
    countCache.delete(oldest)
  }
}

export function cachedCount(sessionId) {
  const entry = countCache.get(sessionId)
  if (entry === undefined) return undefined
  // Refresh recency so the LRU evicts the least recently LISTED session, not
  // merely the least recently counted one.
  countCache.delete(sessionId)
  countCache.set(sessionId, entry)
  return entry
}

// Message count for one session from its raw log. `readSession` costs one
// corpus observation — the same as listEvents — and additionally returns the
// exact fork-inherited cut: the snapshot `header` carries only `isSeeded`,
// never the cut length, so the inherited prefix can only be excluded via
// `inheritedEventCount` (seqs below it belong to the fork parent).
async function computeCount(ctx, sessionId) {
  const query = ctx.get('sessionQuery')
  // Never null/undefined per the SessionQueryEngine contract (a failure
  // throws and is swallowed by the counting job's catch).
  const inspection = await query.readSession(sessionId)
  const cut = inspection.inheritedEventCount
  let count = 0
  for (const event of inspection.events) {
    if (event.seq >= cut && (event.type === 'user/message' || event.type === 'assistant/message')) {
      count += 1
    }
  }
  return count
}

export function countPending(sessionId) {
  return countInflight.has(sessionId) || countQueue.some((job) => job.sessionId === sessionId)
}

// Enqueue exactly one counting job per session per revision: skip when the
// cache already matches, when a job is in flight, or when one is queued.
// enqueueCount/pumpCounts are fully synchronous up to the job's first await,
// so two concurrent list() calls cannot push duplicate jobs for one session.
export function enqueueCount(ctx, sessionId, revision) {
  if (!ctx.get('sessionQuery') || countInflight.has(sessionId)) return
  const cached = cachedCount(sessionId)
  if (cached && cached.revision === revision) return
  if (countQueue.some((job) => job.sessionId === sessionId)) return
  countQueue.push({ sessionId, revision })
  pumpCounts(ctx)
}

function pumpCounts(ctx) {
  while (countRunning < CONCURRENCY && countQueue.length > 0) {
    const job = countQueue.shift()
    countRunning += 1
    countInflight.add(job.sessionId)
    ;(async () => {
      try {
        const messageCount = await computeCount(ctx, job.sessionId)
        rememberCount(job.sessionId, { revision: job.revision, messageCount })
      } catch {
        /* leave uncached; the next poll retries */
      } finally {
        countRunning -= 1
        countInflight.delete(job.sessionId)
        pumpCounts(ctx)
      }
    })()
  }
}

/** 只丢缓存：restore 之后日志不再被隐藏，重新归档时必须按当前 revision 重算。 */
export function dropCachedCount(sessionId) {
  countCache.delete(sessionId)
}

/** 丢缓存与在飞标记：这些 id 的记录已被清理，不再需要消息数。 */
export function forgetCount(sessionId) {
  countCache.delete(sessionId)
  countInflight.delete(sessionId)
}

/** 清空整个计数子系统（fiber dispose：旧 context 的任务不得继续泵队列）。 */
export function resetCounts() {
  countCache.clear()
  countQueue.length = 0
  countInflight.clear()
}
