// dsh-archived-sessions — Client half (persistent, web module-loader format).
//
// Registers the `settings.section` entry "归档会话" with the full management
// UI (list / preview / restore / delete), calling the Host through the
// `remote.archivedSessions` namespace mounted by THIS entry (never list it in
// `inject` — that would deadlock the entry).
//
// 本文件结构（单文件是硬约束：DSH 的 module loader 只加载这一个文件，内部不得
// 新增相对 require()/import，因此所有拆分都在文件内完成）：
//   1. 样式注入与 CSS       insertCss / CSS
//   2. Remote 命名空间声明  passthroughSchema / strictCodec / CONTRIBUTION
//   3. 展示常量与格式化     ORPHAN_SECTIONS / PANEL_ROW_LIMIT / CONFIRM_WORD /
//                           formatDateTime
//   4. 单条卡片             SessionCard / DeleteConfirmPanel
//   5. 数据与交互 hooks     列表 / 预览 / 单条操作 / 批量 / 孤儿扫描 / 失效记录
//   6. 主段                 ArchivedSessionsSection（只做编排）
//   7. 渲染子组件           renderXxx（直接调用，元素树与拆分前一致）
//   8. 入口                 apply()

window.__ModuleLoader__.load({
	id: "dsh-archived-sessions",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");

		// --- 一、样式注入与 CSS ---------------------------------------------
		/** Package-owned <style> host — the persistent client has no `styles` builtin. */
		let styleEl = null;
		function insertCss(css) {
			if (styleEl === null || !document.contains(styleEl)) {
				styleEl = document.createElement("style");
				// data-plugin lets the client-modules materializer / HMR cleanup
				// claim and remove this tag with the plugin's other owned styles.
				styleEl.setAttribute("data-plugin", "dsh-archived-sessions");
				styleEl.setAttribute("data-plugin-css", "dsh-archived-sessions");
				document.head.appendChild(styleEl);
			}
			const node = document.createTextNode(css);
			styleEl.appendChild(node);
			return function dispose() {
				if (node.parentNode === styleEl) styleEl.removeChild(node);
			};
		}

		const CSS = `
.as-section{max-width:720px;color:var(--dsw-alias-label-primary);flex-direction:column;gap:12px;display:flex;font-family:inherit}
.as-title{margin:0;font-size:18px;font-weight:600}
.as-intro{color:var(--dsw-alias-label-secondary);margin:0;font-size:13px;line-height:20px}
.as-notice{margin:0;font-size:13px;line-height:20px}
.as-notice-success{color:var(--dsw-alias-state-success-primary)}
.as-notice-error{color:var(--dsw-alias-state-error-primary)}
.as-loading,.as-empty{color:var(--dsw-alias-label-secondary);margin:0;font-size:13px;line-height:20px;padding:16px 0;text-align:center}
.as-list{margin:0;padding:0;list-style:none;flex-direction:column;gap:8px;display:flex}
.as-card{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);border-radius:12px;flex-direction:column;transition:border-color .16s,background .16s;display:flex}
.as-card:hover{border-color:var(--dsw-alias-label-dimmed)}
.as-cardHead{flex-direction:row;align-items:center;gap:12px;padding:12px 14px;display:flex}
.as-cardTitles{flex-direction:column;gap:4px;min-width:0;flex:1;display:flex}
.as-titleRow{flex-direction:row;align-items:center;gap:6px;min-width:0;display:flex;flex-wrap:wrap}
.as-cardTitle{font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere}
.as-tag{white-space:nowrap;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);border-radius:999px;padding:0 7px;font-size:11px;font-weight:500;line-height:17px}
.as-tag-live{color:var(--dsw-alias-state-warn-primary);border-color:var(--dsw-alias-state-warn-primary)}
.as-tag-stale{color:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.as-cardMeta{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;overflow-wrap:anywhere}
.as-cardId,.as-hint{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.as-actions{flex-direction:row;gap:6px;flex:none;display:flex}
.as-btn{appearance:none;font:inherit;cursor:pointer;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px 10px;font-size:13px;line-height:18px}
.as-btn:hover:not(:disabled){border-color:var(--dsw-alias-label-dimmed);background:var(--dsw-alias-interactive-bg-hover)}
.as-btn:disabled{opacity:.5;cursor:default}
.as-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.as-btn-primary{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.as-btn-danger{color:var(--dsw-alias-state-error-primary)}
.as-preview{border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);border-radius:0 0 12px 12px;flex-direction:column;gap:8px;padding:10px 14px;display:flex}
.as-previewTitle{color:var(--dsw-alias-label-tertiary);margin:0;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
.as-msg{flex-direction:column;gap:2px;display:flex}
.as-msgRole{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:600}
.as-msgText{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;white-space:pre-wrap;overflow-wrap:anywhere}
.as-msgTools{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.as-confirm{border-top:1px solid var(--dsw-alias-border-l1);flex-direction:column;gap:8px;padding:10px 14px;display:flex}
.as-warn{color:var(--dsw-alias-state-warn-primary);margin:0;font-size:13px;line-height:20px;white-space:pre-line}
.as-input{appearance:none;font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:6px 10px;font-size:13px;line-height:18px}
.as-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.as-confirmRow{flex-direction:row;gap:8px;justify-content:flex-end;display:flex}
.as-bulkBar{flex-direction:row;align-items:center;gap:8px;flex-wrap:wrap;display:flex}
.as-check{width:16px;height:16px;flex:none;cursor:pointer;accent-color:var(--dsw-alias-brand-primary)}
.as-bulkConfirm{flex-direction:column;gap:8px;display:flex}
.as-bulkList{margin:0;padding-left:18px;max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:4px}
.as-bulkItem{font-size:13px;line-height:18px;overflow-wrap:anywhere}
.as-bulkModes{flex-direction:column;gap:4px;display:flex}
.as-bulkMode{flex-direction:row;align-items:center;gap:6px;font-size:13px;cursor:pointer;display:flex}
.as-bulkAck{flex-direction:row;align-items:center;gap:6px;font-size:13px;cursor:pointer;display:flex}
.as-bulkResults{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;flex-direction:column;gap:6px;padding:10px 12px;display:flex}
.as-groupHead{margin:6px 0 0;font-size:13px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary)}
`;

		// --- 二、Remote 命名空间声明（客户端贡献 + strict codec 工厂） --------
		// The `remote.archivedSessions` namespace is mounted by THIS entry; it
		// must therefore never appear in `inject`. Codecs are "strict" with
		// passthrough schemas: the Gateway requires a create() factory and calls
		// `codec.create().parse(value)`; the Host Gateway validates via SRC markers.
		function passthroughSchema() {
			return { parse: (value) => value };
		}
		function strictCodec(typeSymbol) {
			return { mode: "strict", typeSymbol: typeSymbol, create: () => passthroughSchema() };
		}
		const CONTRIBUTION = {
			package: "dsh-archived-sessions",
			descriptors: [
				{
					id: "dsh-archived-sessions#archivedSessions/list",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "list",
					invocation: { kind: "direct" },
					parameters: [],
					result: strictCodec("dsh-archived-sessions#archivedSessions/list:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/preview",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "preview",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionId", wire: "sessionId", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/preview:sessionId") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/preview:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/restore",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "restore",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionId", wire: "sessionId", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/restore:sessionId") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/restore:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/deleteSession",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "deleteSession",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionId", wire: "sessionId", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:sessionId") },
						{ name: "titleConfirm", wire: "titleConfirm", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:titleConfirm") },
						{ name: "displayedTitle", wire: "displayedTitle", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:displayedTitle") },
						{ name: "allowChildren", wire: "allowChildren", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:allowChildren") },
						{ name: "cascadeChildren", wire: "cascadeChildren", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:cascadeChildren") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/deleteSession:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/planDelete",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "planDelete",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionIds", wire: "sessionIds", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/planDelete:sessionIds") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/planDelete:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/deleteSessions",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "deleteSessions",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionIds", wire: "sessionIds", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSessions:sessionIds") },
						{ name: "cascadeMode", wire: "cascadeMode", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSessions:cascadeMode") },
						{ name: "confirmWord", wire: "confirmWord", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/deleteSessions:confirmWord") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/deleteSessions:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/scanOrphans",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "scanOrphans",
					invocation: { kind: "direct" },
					parameters: [],
					result: strictCodec("dsh-archived-sessions#archivedSessions/scanOrphans:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/purgeOrphans",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "purgeOrphans",
					invocation: { kind: "direct" },
					parameters: [
						{ name: "sessionIds", wire: "sessionIds", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/purgeOrphans:sessionIds") },
						{ name: "confirmWord", wire: "confirmWord", source: "json", codec: strictCodec("dsh-archived-sessions#archivedSessions/purgeOrphans:confirmWord") }
					],
					result: strictCodec("dsh-archived-sessions#archivedSessions/purgeOrphans:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				},
				{
					id: "dsh-archived-sessions#archivedSessions/purgeStaleRecords",
					service: "archivedSessions",
					namespace: "archivedSessions",
					method: "purgeStaleRecords",
					invocation: { kind: "direct" },
					parameters: [],
					result: strictCodec("dsh-archived-sessions#archivedSessions/purgeStaleRecords:result"),
					sourceLocation: { "file": "dsh-archived-sessions/lib/client.js", "line": 1, "column": 1 }
				}
			]
		};

		// --- 三、展示常量与格式化 -------------------------------------------
		// Display label for an archived id whose session log no longer exists is
		// NOT duplicated here: `list()` reports the Host's `staleLabel`, and the
		// delete gate accepts the string the UI displayed (`displayedTitle`) plus
		// the session id, so the two halves agree without sharing a constant.

		// Presentation of the orphan scan's three kinds, in listing order. The
		// CLASSIFICATION is the Host's (`classifyOrphan` in lib/plan.js); these are
		// only labels and explanations, and a candidate whose kind the Host did not
		// report falls into the last section so an older Host still lists it.
		const ORPHAN_SECTIONS = [
			{
				kind: 'suspect',
				label: '可疑残留',
				note: '日志在、cwd 属于已注册工作区、却没有工作区归属 —— 这才是删除残留的形态；标着「不可读」的更确定。清理它们是安全的。',
			},
			{
				kind: 'subagent',
				label: '子代理子会话',
				note: '每委派一次子代理就产生一条；DSH 不给它们工作区归属，侧栏也不显示。「父会话仍在」的那些是你现役会话的委派历史，删掉会丢内容。',
			},
			{
				kind: 'unaccounted',
				label: '未分组的普通会话',
				note: 'cwd 没有注册工作区，本来就会显示在侧栏「未分组」；删掉会丢内容。',
			},
		];

		// 面板里逐条结果最多展开多少行，其余折成一行「其余 N 条」。批量删除与
		// 失效记录清理共用同一个上限（两处都按它 slice，再据此算剩余数）。
		const PANEL_ROW_LIMIT = 20;

		// 批量删除与孤儿清理的确认词。Host 侧 plan.js 的 BULK_CONFIRM_WORD 是
		// 权威值（Host 会再校验一次），这里是 UI 排版用的同值副本。
		const CONFIRM_WORD = '删除';

		function formatDateTime(ts) {
			if (!ts) return '—';
			const d = new Date(ts);
			const pad = (n) => String(n).padStart(2, '0');
			const now = new Date();
			const datePart = d.getFullYear() === now.getFullYear()
				? pad(d.getMonth() + 1) + '-' + pad(d.getDate())
				: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
			return datePart + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
		}

		// --- 四、单条归档记录卡片 -------------------------------------------
		function SessionCard(props) {
			const { item, expanded, preview, confirming, busy, disabled, bulkMode, selected, onToggleSelected,
				onTogglePreview, onRestore, onStartDelete, onCancelDelete, onConfirmDelete, onForceDelete, onCascadeDelete,
				deleteInput, deleteHint, onDeleteInputChange, childrenAck } = props;
			const busyOn = busy !== null && busy.id === item.sessionId;
			const metaParts = [];
			metaParts.push(item.workspace ? '工作区：' + item.workspace.title : '未分组');
			metaParts.push('最后活跃：' + formatDateTime(item.lastActiveAt));
			if (item.messageCount === null) {
				metaParts.push(item.statsPending ? '消息数：统计中…' : '消息数：—');
			} else {
				metaParts.push('消息数：' + item.messageCount);
			}
			const metaText = metaParts.join(' · ');

			// 确认面板整体搬进 DeleteConfirmPanel：卡片只负责编排，面板自己拿 props。
			// （面板没有 hooks，直接调用而不是 createElement，元素树与拆分前等价。）
			const confirmPanel = confirming ? DeleteConfirmPanel(props) : null;

			return React.createElement('li', { className: 'as-card' },
				React.createElement('div', { className: 'as-cardHead' },
					bulkMode === true && React.createElement('input', {
						type: 'checkbox',
						className: 'as-check',
						checked: selected === true,
						'aria-label': '选择会话「' + item.title + '」',
						onChange: () => onToggleSelected(item.sessionId),
					}),
					React.createElement('div', { className: 'as-cardTitles' },
						React.createElement('span', { className: 'as-titleRow' },
							React.createElement('span', { className: 'as-cardTitle' }, item.title),
							item.missing && React.createElement('span', { className: 'as-tag as-tag-stale' }, '日志已不存在'),
							item.unreadable && React.createElement('span', { className: 'as-tag as-tag-live' }, '不可读 · 需迁移/升级'),
							item.formatStatus === 'migration-required' && React.createElement('span', { className: 'as-tag' }, '待迁移'),
							item.live && React.createElement('span', { className: 'as-tag as-tag-live' }, '仍在内存 · 将加入待删除'),
						),
						React.createElement('span', { className: 'as-cardMeta' }, metaText),
						React.createElement('span', { className: 'as-cardId' }, '会话 ID：' + item.sessionId),
					),
					React.createElement('div', { className: 'as-actions' },
						!item.missing && React.createElement('button', {
							type: 'button',
							className: 'as-btn',
							onClick: () => onTogglePreview(item),
							disabled,
						}, expanded ? '收起' : '预览'),
						React.createElement('button', {
							type: 'button',
							className: 'as-btn as-btn-primary',
							onClick: () => onRestore(item),
							disabled,
						}, busyOn && busy.kind === 'restore' ? '恢复中…' : '恢复到工作区'),
						React.createElement('button', {
							type: 'button',
							className: 'as-btn as-btn-danger',
							onClick: () => onStartDelete(item),
							disabled,
						}, busyOn && busy.kind === 'delete' ? '删除中…' : '删除'),
					),
				),
				expanded && !item.missing && React.createElement('div', { className: 'as-preview' },
					React.createElement('p', { className: 'as-previewTitle' }, '对话预览（开头 6 条）'),
					(preview === undefined || preview.phase === 'loading') &&
						React.createElement('p', { className: 'as-loading' }, '加载中…'),
					preview !== undefined && preview.phase === 'error' &&
						React.createElement('p', { className: 'as-notice as-notice-error', role: 'alert' }, preview.error),
					preview !== undefined && preview.phase === 'ready' && preview.messages.length === 0 &&
						React.createElement('p', { className: 'as-loading' }, '该会话没有可显示的对话内容。'),
					preview !== undefined && preview.phase === 'ready' && preview.messages.map((message, index) =>
						React.createElement('div', { key: index, className: 'as-msg' },
							React.createElement('span', { className: 'as-msgRole' }, message.role === 'user' ? '用户' : '助手'),
							message.text !== '' && React.createElement('span', { className: 'as-msgText' }, message.text),
							Array.isArray(message.tools) && message.tools.length > 0 &&
								React.createElement('span', { className: 'as-msgTools' },
									'🔧 调用了 ' + message.tools.map((name) => '「' + name + '」').join('、') + ' 工具'),
						),
					),
				),
				confirmPanel,
			);
		}

		/**
		 * 单条会话的删除确认面板。
		 *
		 * 拆出来之前它是 SessionCard 里的一段条件渲染；这里保持同一份 DOM 与文案，
		 * 只是让卡片的主结构（标题行 / 操作按钮 / 预览）重新可读。
		 */
		function DeleteConfirmPanel(props) {
			const { item, busy, disabled, childrenAck, deleteInput, deleteHint,
				onDeleteInputChange, onCancelDelete, onConfirmDelete, onForceDelete, onCascadeDelete } = props;
			const busyOn = busy !== null && busy.id === item.sessionId;
			// The confirmation panel. A live session is not refused: the Host asks
			// the official archive seam to stop its running work and QUEUES the
			// delete, which completes once the session leaves memory — the panel
			// notes that and continues. An unreadable log is refused by the Host
			// (deleting only the records would orphan it).
			/* The Host is the authoritative validator (durable title →
			   cwd basename → session id; see deleteSession). The gate
			   requires only a deliberate non-empty input so a displayed
			   summary that differs from the Host's expected value cannot
			   dead-lock the confirm: the Host's rejection names the exact
			   value to type, and the placeholder hint shows the candidates
			   up front (见 useSingleSessionActions 的 startDelete). */
			return React.createElement('div', { className: 'as-confirm' },
				item.missing && React.createElement('p', { className: 'as-hint' },
					'这条归档记录指向的会话日志已经不存在：删除只会清掉这条失效记录，不会删除任何会话内容。'),
				item.unreadable && React.createElement('p', { className: 'as-hint' },
					'该会话的日志文件存在，但当前 DSH 版本读不了（需要迁移或升级 DSH）：' +
					'为避免只删记录、把日志留成孤儿，Host 会拒绝这次删除。请先迁移/升级 DSH，' +
					'或用「恢复到工作区」把它移出归档列表。'),
				item.live && React.createElement('p', { className: 'as-hint' },
					'该会话仍在内存中：删除会先请官方接缝停止它的运行中工作，然后把它加入待删除队列 —— ' +
					'等它退出内存后自动完成（最迟下次重启 DSH）。这样它的日志不会被写回成无归属的孤儿。'),
				React.createElement('p', { className: 'as-warn', role: 'alert' },
					'删除不可恢复：' + (item.missing
						? '将永久移除这条失效归档记录（没有日志文件可删）。'
						: '该会话的日志文件将被永久删除。') +
					'请输入会话标题或会话 ID 以确认：'),
				React.createElement('p', { className: 'as-hint' }, '会话 ID：' + item.sessionId),
				React.createElement('input', {
					className: 'as-input',
					value: deleteInput,
					placeholder: deleteHint || item.title,
					onChange: (event) => onDeleteInputChange(event.target.value),
					onKeyDown: (event) => {
						if (event.key !== 'Enter' || deleteInput.trim().length === 0 || disabled) return;
						if (childrenAck !== null && childrenAck !== undefined) onForceDelete(item);
						else onConfirmDelete(item);
					},
					autoFocus: true,
				}),
				childrenAck !== null && childrenAck !== undefined && React.createElement('p', { className: 'as-warn', role: 'alert' },
					'该会话有 ' + childrenAck.count + ' 个子会话（可一并删除 ' + childrenAck.deletable + ' 个' +
					(childrenAck.live > 0 ? '，另有 ' + childrenAck.live + ' 个仍在运行、会被跳过' : '') + '）。' +
					'子会话的日志是独立的：选「仅删父会话」它们会保留（只失去父会话关联）；选「连同子会话」会一起永久删除。'),
				React.createElement('div', { className: 'as-confirmRow' },
					React.createElement('button', { type: 'button', className: 'as-btn', onClick: onCancelDelete, disabled }, '取消'),
					(childrenAck !== null && childrenAck !== undefined)
						? React.createElement(React.Fragment, null,
							React.createElement('button', {
								type: 'button',
								className: 'as-btn',
								onClick: () => onForceDelete(item),
								disabled: deleteInput.trim().length === 0 || disabled,
							}, busyOn && busy.kind === 'delete' ? '处理中…' : '仅删父会话'),
							React.createElement('button', {
								type: 'button',
								className: 'as-btn as-btn-danger',
								onClick: () => onCascadeDelete(item),
								disabled: deleteInput.trim().length === 0 || disabled || childrenAck.deletable === 0,
							}, '连同 ' + childrenAck.deletable + ' 个子会话一起删除'),
						)
						: React.createElement('button', {
							type: 'button',
							className: 'as-btn as-btn-danger',
							onClick: () => onConfirmDelete(item),
							disabled: deleteInput.trim().length === 0 || disabled,
						}, busyOn && busy.kind === 'delete' ? '删除中…' : '确认删除'),
				),
			);
		}

		// --- 五、数据与交互 hooks -------------------------------------------

		// Stable fallback snapshots / subscription for useSyncExternalStore: the
		// hook loops when getSnapshot returns a fresh identity per call, so both
		// the fallback values and the no-op subscribe are module-level singletons.
		const EMPTY_SESSIONS = { byId: {} };
		const EMPTY_WORKSPACES = { archivedSessionIds: [] };
		function noopSubscribe() { return function noopUnsubscribe() {}; }
		function emptySessionsSnapshot() { return EMPTY_SESSIONS; }
		function emptyWorkspacesSnapshot() { return EMPTY_WORKSPACES; }

		// ---------------------------------------------------------------------
		// 每个 hook 负责一条完整的用户流程（列表 / 预览 / 单条操作 / 批量 / 孤儿扫描 /
		// 失效记录清理）。主段只负责组合它们并按顺序渲染各面板，所以新增一条流程
		// 不会再让主段变长。
		//
		// 所有 hook 都无条件调用（hooks 顺序稳定）；hook 内部的代码与拆分前逐行
		// 相同，只是把「原来闭包里的变量」换成了入参与返回值。
		// ---------------------------------------------------------------------

		/**
		 * 订阅会话摘要与归档集合两个 store。
		 *
		 * settings.section 槽位只给 { close }，所以这两个 feed 直接从 client
		 * services 读取；store 的 subscribe/getSnapshot 是原型方法，必须一次性
		 * bind 并 memo（useSyncExternalStore 需要稳定标识，每次返回新快照会死循环）。
		 */
		function useSessionStoreFeeds(sessionsSvc, workspacesSvc) {
			// Standard feeds: reactive session summaries + archive-set version.
			const sessionsStore = sessionsSvc ? sessionsSvc.list : null;
			const workspacesStore = workspacesSvc ? workspacesSvc.list : null;
			const subscribeSessions = React.useMemo(
				() => sessionsStore ? sessionsStore.subscribe.bind(sessionsStore) : noopSubscribe,
				[sessionsStore],
			);
			const snapshotSessions = React.useMemo(
				() => sessionsStore ? sessionsStore.getSnapshot.bind(sessionsStore) : emptySessionsSnapshot,
				[sessionsStore],
			);
			const subscribeWorkspaces = React.useMemo(
				() => workspacesStore ? workspacesStore.subscribe.bind(workspacesStore) : noopSubscribe,
				[workspacesStore],
			);
			const snapshotWorkspaces = React.useMemo(
				() => workspacesStore ? workspacesStore.getSnapshot.bind(workspacesStore) : emptyWorkspacesSnapshot,
				[workspacesStore],
			);
			const sessionsList = React.useSyncExternalStore(subscribeSessions, snapshotSessions);
			const workspacesList = React.useSyncExternalStore(subscribeWorkspaces, snapshotWorkspaces);
			const byId = sessionsList.byId;
			const archivedVersion = workspacesList.archivedSessionIds;
			return { byId, archivedVersion };
		}

		/**
		 * 预览缓存与展开状态。
		 *
		 * 预览按 sessionId 缓存；删/恢复后由列表加载调 prunePreviews 剪掉，否则
		 * 缓存会随长时间开着的设置页无界增长。
		 */
		function useArchivePreview(remote) {
			const [expandedId, setExpandedId] = React.useState(null);
			const [previews, setPreviews] = React.useState({});
			/* Prune previews for sessions that left the archive set
			   (deleted / restored) — otherwise the cache grows without
			   bound over a long session. */
			const prunePreviews = (next) => {
				setPreviews((prev) => {
					const ids = new Set(next.map((item) => item.sessionId));
					const kept = {};
					for (const key of Object.keys(prev)) if (ids.has(key)) kept[key] = prev[key];
					return kept;
				});
			};
			const togglePreview = (item) => {
				if (expandedId === item.sessionId) {
					setExpandedId(null);
					return;
				}
				setExpandedId(item.sessionId);
				if (previews[item.sessionId] || item.missing) return;
				setPreviews((prev) => ({ ...prev, [item.sessionId]: { phase: 'loading' } }));
				remote().preview(item.sessionId)
					.then((result) => {
						setPreviews((prev) => ({
							...prev,
							[item.sessionId]: { phase: 'ready', messages: result && Array.isArray(result.messages) ? result.messages : [] },
						}));
					})
					.catch((error) => {
						setPreviews((prev) => ({
							...prev,
							[item.sessionId]: { phase: 'error', error: String((error && error.message) || error) },
						}));
					});
			};
			return { expandedId, previews, togglePreview, prunePreviews };
		}

		/**
		 * 归档列表数据：首屏加载、归档集合变化后的静默刷新、后台统计轮询。
		 *
		 * 静默刷新（silent=true）不把列表打回 loading 态；请求带单调递增的序号，
		 * 迟到的响应不能覆盖更新的那次结果。
		 */
		function useArchiveList({ remote, archivedVersion, refreshSessions, prunePreviews }) {
			const [phase, setPhase] = React.useState('loading');
			const [items, setItems] = React.useState([]);
			const [pendingIds, setPendingIds] = React.useState([]);
			// The Host owns the stale-row wording (list().staleLabel); the client
			// only renders it, so no second copy can drift.
			const [staleLabel, setStaleLabel] = React.useState('');
			const [listError, setListError] = React.useState(null);
			const retries = React.useRef(0);
			// Monotonic request id: archive changes, the stats poll and
			// restore/delete all call load(), so a slow response must never
			// overwrite the state a newer response already installed.
			const loadSeq = React.useRef(0);
			// silent refreshes update data without flashing the whole list back to
			// the loading state (stats polls and archive-set changes use them).
			const load = (silent) => {
				loadSeq.current += 1;
				const seq = loadSeq.current;
				if (!silent) setPhase('loading');
				remote().list()
					.then((result) => {
						/* A newer load already started (archive set changed, poll tick,
						   restore/delete refresh). This response is stale: applying it
						   would roll the page back to an older archive view. */
						if (seq !== loadSeq.current) return;
						const next = result && Array.isArray(result.items) ? result.items : [];
						setItems(next);
						setStaleLabel(result && typeof result.staleLabel === 'string' ? result.staleLabel : '');
						setPendingIds(result && Array.isArray(result.pendingIds) ? result.pendingIds : []);
						setListError(result && result.error ? result.error : null);
						setPhase('ready');
						/* A queued deletion completed since the previous poll: the Host no
						   longer lists those sessions, but the sidebar's session store still
						   holds their rows — and because the completion also dropped their
						   archive entry, those rows would render as ungrouped ghosts. Re-pull
						   the baseline so they leave the sidebar with the same tick. */
						if (result && Array.isArray(result.drainedIds) && result.drainedIds.length > 0) refreshSessions();
						prunePreviews(next);
						if (!next.some((item) => item.messageCount === null)) retries.current = 0;
					})
					.catch((error) => {
						if (seq !== loadSeq.current) return;
						if (!silent) {
							setItems([]);
							setListError(String((error && error.message) || error));
							setPhase('ready');
						}
					});
			};

			React.useEffect(() => {
				load(false);
			}, []);

			// Reload silently when the archive set changes elsewhere.
			const prevArchived = React.useRef(archivedVersion);
			React.useEffect(() => {
				if (prevArchived.current !== archivedVersion) {
					prevArchived.current = archivedVersion;
					load(true);
				}
			}, [archivedVersion]);

			// Re-poll silently while the Host still reports background stats in flight.
			React.useEffect(() => {
				if (phase !== 'ready') return;
				if (!items.some((item) => item.messageCount === null && item.statsPending)) return;
				if (retries.current >= 120) return;
				retries.current += 1;
				const handle = setTimeout(() => load(true), 2000);
				return () => clearTimeout(handle);
			}, [phase, items]);

			return { phase, items, pendingIds, staleLabel, listError, load };
		}

		/**
		 * 单条会话的交互：恢复到工作区，以及删除确认流程。
		 *
		 * 删除确认的校验以 Host 为准，客户端只收集输入并展示结果；busy 是整页
		 * 禁用其他按钮的唯一来源。
		 */
		function useSingleSessionActions({ remote, refreshSessions, load, setNotice, staleLabel }) {
			const [confirmingId, setConfirmingId] = React.useState(null);
			const [deleteInput, setDeleteInput] = React.useState('');
			const [confirmHint, setConfirmHint] = React.useState(null);
			const [childrenAck, setChildrenAck] = React.useState(null);
			const [busy, setBusy] = React.useState(null);

			const restore = (item) => {
				setBusy({ id: item.sessionId, kind: 'restore' });
				setNotice(null);
				remote().restore(item.sessionId)
					.then((result) => {
						if (result && result.workspaceTitle) {
							setNotice({ kind: 'success', text: '已恢复到工作区「' + result.workspaceTitle + '」' });
						} else {
							setNotice({ kind: 'success', text: '已恢复（原工作区已删除，会话将出现在未分组）' });
						}
						refreshSessions(); /* restoring must also refresh the sidebar baseline */
						load(true);
					})
					.catch((error) => {
						setNotice({ kind: 'error', text: '恢复失败：' + String((error && error.message) || error) });
					})
					.finally(() => setBusy(null));
			};

			const startDelete = (item) => {
				setNotice(null);
				setConfirmingId(item.sessionId);
				setDeleteInput('');
				setChildrenAck(null);
				/* The Host accepts the displayed title, the durable title, the cwd
				   basename, or the session id; the hint names the displayed title
				   and always offers the session id as the fallback. A missing log
				   has no title to copy, so the Host's stale label (or the id) is
				   what the row shows. */
				if (item.missing) {
					setConfirmHint(staleLabel ? staleLabel + '（或会话 ID）' : '该记录已无日志，请输入会话 ID');
				} else {
					setConfirmHint(item.title + '（或会话 ID）');
				}
			};

			const cancelDelete = () => {
				setConfirmingId(null);
				setDeleteInput('');
				setChildrenAck(null);
			};

			/* Shared delete runner. A first attempt on a session that still has
			   children comes back as { needsChildrenAck } instead of an error, so
			   the UI can warn and let the user choose "parent only" or "parent +
			   subtree". */
			const runDelete = (item, allowChildren, cascadeChildren) => {
				setBusy({ id: item.sessionId, kind: 'delete' });
				setNotice(null);
				remote().deleteSession(item.sessionId, deleteInput, item.title, allowChildren, cascadeChildren)
					.then((result) => {
						if (result && result.needsChildrenAck === true) {
							const count = typeof result.childCount === 'number' ? result.childCount : 0;
							const deletable = typeof result.deletableCount === 'number' ? result.deletableCount : count;
							const live = typeof result.liveCount === 'number' ? result.liveCount : 0;
							setChildrenAck({ id: item.sessionId, count, deletable, live });
							setNotice({ kind: 'error', text: '该会话有 ' + count + ' 个子会话。请选择「仅删父会话」或「连同子会话一起删除」。' });
							return;
						}
						/* A live session is never deleted in place: the Host asked the official
						   archive seam to stop its work and queued the deletion instead. Saying
						   "已永久删除" here would be a lie the user cannot reconcile with the
						   session still existing. */
						if (result && result.pending === true) {
							const queued = result && Array.isArray(result.pendingIds) ? result.pendingIds : [];
							let text = '会话「' + item.title + '」尚未删除：'
								+ (typeof result.reason === 'string' && result.reason !== ''
									? result.reason
									: '该会话仍在内存中，退出内存后自动完成（最迟下次重启 DSH）。');
							if (queued.length > 0) text += '（队列中 ' + queued.length + ' 个）';
							if (typeof result.stopError === 'string' && result.stopError !== '') {
								text += ' 停止其运行中工作的请求未成功：' + result.stopError + '。';
							}
							setNotice({ kind: 'success', text: text });
							setConfirmingId(null);
							setDeleteInput('');
							setChildrenAck(null);
							refreshSessions();
							load(true);
							return;
						}
						const kids = result && Array.isArray(result.deletedChildren) ? result.deletedChildren : [];
						const skipped = result && Array.isArray(result.skippedChildren) ? result.skippedChildren : [];
						let text = '已永久删除会话「' + item.title + '」';
						if (kids.length > 0) text += '，并删除 ' + kids.length + ' 个子会话';
						if (skipped.length > 0) text += '（' + skipped.length + ' 个仍在运行的子会话已跳过）';
						setNotice({ kind: 'success', text: text });
						setConfirmingId(null);
						setDeleteInput('');
						setChildrenAck(null);
						refreshSessions();
						load(true);
					})
					.catch((error) => {
						setNotice({ kind: 'error', text: '删除失败：' + String((error && error.message) || error) });
					})
					.finally(() => setBusy(null));
			};
			const confirmDelete = (item) => runDelete(item, false, false);
			const forceDelete = (item) => runDelete(item, true, false);
			const cascadeDelete = (item) => runDelete(item, true, true);
			return { busy, restore, confirmingId, deleteInput, confirmHint, childrenAck,
				startDelete, cancelDelete, confirmDelete, forceDelete, cascadeDelete, setDeleteInput };
		}

		/**
		 * 批量删除：选择集、Delete 计划、级联模式与逐条结果。
		 *
		 * 选择只是客户端状态；哪些子会话会被删、能不能现在删，都由 Host 的
		 * planDelete/deleteSessions 决定 —— UI 不重新实现策略。
		 */
		function useBulkDelete({ remote, refreshSessions, load, setNotice }) {
			const [bulkMode, setBulkMode] = React.useState(false);
			const [selectedIds, setSelectedIds] = React.useState([]);
			const [bulkPlan, setBulkPlan] = React.useState(null);
			const [cascadeMode, setCascadeMode] = React.useState('classified');
			const [bulkAck, setBulkAck] = React.useState(false);
			const [bulkWord, setBulkWord] = React.useState('');
			const [bulkBusy, setBulkBusy] = React.useState(false);
			const [bulkResults, setBulkResults] = React.useState(null);

			const exitBulk = () => {
				setBulkMode(false);
				setSelectedIds([]);
				setBulkPlan(null);
				setBulkAck(false);
				setBulkWord('');
				setBulkResults(null);
			};
			const toggleSelected = (sessionId) => setSelectedIds((current) =>
				current.includes(sessionId) ? current.filter((id) => id !== sessionId) : current.concat([sessionId]));
			const clearSelected = () => setSelectedIds([]);

			const openBulkDelete = () => {
				const ids = selectedIds.slice();
				if (ids.length === 0) {
					setNotice({ kind: 'error', text: '请先勾选要删除的会话。' });
					return;
				}
				setBulkBusy(true);
				setBulkResults(null);
				remote().planDelete(ids).then((result) => {
					if (!result || result.ok !== true) throw new Error((result && result.error) || '无法规划批量删除');
					setBulkPlan(result);
					setCascadeMode(result.defaultMode === 'all' || result.defaultMode === 'keep' ? result.defaultMode : 'classified');
					setBulkAck(false);
					setBulkWord('');
				}).catch((error) => {
					setNotice({ kind: 'error', text: '批量删除准备失败：' + String((error && error.message) || error) });
				}).then(() => setBulkBusy(false));
			};

			const runBulkDelete = () => {
				if (bulkPlan === null || bulkPlan.ok !== true) return;
				const ids = bulkPlan.items.map((entry) => entry.sessionId);
				setBulkBusy(true);
				remote().deleteSessions(ids, cascadeMode, bulkWord).then((result) => {
					setBulkResults(result);
					const summary = result && result.summary ? result.summary : null;
					const text = summary === null
						? '批量删除已完成。'
						: '批量删除：成功 ' + summary.deleted + ' 个'
							+ (summary.pending > 0 ? '，待删除 ' + summary.pending + ' 个（退出内存后自动完成）' : '')
							+ (summary.failed > 0 ? '，失败 ' + summary.failed + ' 个' : '')
							+ (summary.deletedChildren > 0 ? '，连带删除子会话 ' + summary.deletedChildren + ' 个' : '');
					setNotice({ kind: summary !== null && summary.failed > 0 ? 'error' : 'success', text });
					setBulkPlan(null);
					setSelectedIds([]);
					setBulkAck(false);
					setBulkWord('');
					/* The delete dropped the archive entries, so the sidebar's stale rows
					   for these sessions become VISIBLE (as ungrouped) instead of hidden.
					   Re-pull the session baseline in the same tick, or the user is left
					   staring at the sessions they just deleted. */
					if (summary !== null && (summary.deleted > 0 || summary.pending > 0)) refreshSessions();
					load(true);
				}).catch((error) => {
					setNotice({ kind: 'error', text: '批量删除失败：' + String((error && error.message) || error) });
				}).then(() => setBulkBusy(false));
			};
			return { bulkMode, selectedIds, bulkPlan, cascadeMode, bulkAck, bulkWord, bulkBusy,
				bulkResults, setBulkMode, setSelectedIds, setBulkPlan, setCascadeMode, setBulkAck,
				setBulkWord, setBulkResults, exitBulk, toggleSelected, clearSelected, openBulkDelete,
				runBulkDelete };
		}

		/**
		 * 孤儿会话扫描（读操作，直到用户确认清理为止）。
		 *
		 * 孤儿 = 日志还在 ∧ 不属于任何工作区 ∧ 不在归档列表。扫描只报告三类候选
		 * 与每条的证据，清理策略仍在 Host；orphanGroups 只是把候选按类分组（未知
		 * kind 落到最后一组，这样旧 Host 返回的候选也不会消失）。
		 */
		function useOrphanScan({ remote, refreshSessions, load, setNotice }) {
			const [orphans, setOrphans] = React.useState(null);
			const [orphanSelected, setOrphanSelected] = React.useState([]);
			const [orphanAck, setOrphanAck] = React.useState(false);
			const [orphanWord, setOrphanWord] = React.useState('');
			const [orphanBusy, setOrphanBusy] = React.useState(false);
			const [orphanResults, setOrphanResults] = React.useState(null);

			const scanOrphans = () => {
				setOrphanBusy(true);
				setOrphanResults(null);
				remote().scanOrphans().then((result) => {
					if (!result || result.ok !== true) throw new Error((result && result.error) || '扫描失败');
					setOrphans(result);
					setOrphanSelected([]);
					setOrphanAck(false);
					setOrphanWord('');
				}).catch((error) => {
					setNotice({ kind: 'error', text: '孤儿会话扫描失败：' + String((error && error.message) || error) });
				}).then(() => setOrphanBusy(false));
			};

			const runPurgeOrphans = () => {
				if (orphans === null) return;
				setOrphanBusy(true);
				remote().purgeOrphans(orphanSelected.slice(), orphanWord).then((result) => {
					setOrphanResults(result);
					const summary = result && result.summary ? result.summary : null;
					setNotice({
						kind: summary !== null && summary.failed > 0 ? 'error' : 'success',
						text: summary === null ? '孤儿清理已完成。'
							: '孤儿清理：已清除 ' + summary.deleted + ' 个'
								+ (summary.pending > 0 ? '，待删除 ' + summary.pending + ' 个' : '')
								+ (summary.failed > 0 ? '，失败 ' + summary.failed + ' 个' : '')
								+ (summary.skipped > 0 ? '，跳过 ' + summary.skipped + ' 个' : ''),
					});
					setOrphans(null);
					setOrphanSelected([]);
					setOrphanAck(false);
					setOrphanWord('');
					/* Orphans are sidebar rows too: purge them from the session store in the
					   same tick, or the deleted rows linger under 未分组. */
					if (summary !== null && (summary.deleted > 0 || summary.pending > 0)) refreshSessions();
					load(true);
				}).catch((error) => {
					setNotice({ kind: 'error', text: '孤儿清理失败：' + String((error && error.message) || error) });
				}).then(() => setOrphanBusy(false));
			};

			// Group the scan's candidates by kind. An unknown/missing kind (older
			// Host) lands in the last section rather than disappearing.
			const orphanGroups = orphans === null ? [] : ORPHAN_SECTIONS.map((section, index) => ({
				...section,
				items: orphans.items.filter((entry) => {
					const known = ORPHAN_SECTIONS.some((candidate) => candidate.kind === entry.kind);
					return known ? entry.kind === section.kind : index === ORPHAN_SECTIONS.length - 1;
				}),
			}));
			const toggleOrphan = (sessionId) => setOrphanSelected((current) => current.includes(sessionId)
				? current.filter((id) => id !== sessionId)
				: current.concat([sessionId]));

			return { orphans, orphanGroups, orphanSelected, toggleOrphan, orphanAck, setOrphanAck,
				orphanWord, setOrphanWord, orphanBusy, orphanResults, setOrphans, setOrphanResults,
				scanOrphans, runPurgeOrphans };
		}

		/**
		 * 失效归档记录清理（归档 id 背后的日志已经不存在）。
		 *
		 * 这种行不能预览/恢复/删除：唯一有意义的动作是摘掉死记录。Host 会重新
		 * derive 集合并逐 id 探测、跳过仍在内存的会话，也会保留「存在但读不了」
		 * 的 id —— 所以这条清理不可能销毁会话内容。
		 */
		function useStaleCleanup({ remote, refreshSessions, load, setNotice }) {
			const [staleConfirm, setStaleConfirm] = React.useState(false);
			const [staleBusy, setStaleBusy] = React.useState(false);
			const [staleResult, setStaleResult] = React.useState(null);

			const runPurgeStale = () => {
				setStaleBusy(true);
				remote().purgeStaleRecords().then((result) => {
					const removed = result && Array.isArray(result.removed) ? result.removed : [];
					const skippedLive = result && Array.isArray(result.skippedLive) ? result.skippedLive : [];
					const skippedUnreadable = result && Array.isArray(result.skippedUnreadable) ? result.skippedUnreadable : [];
					setStaleResult({ removed, skippedLive, skippedUnreadable });
					setStaleConfirm(false);
					setNotice({
						kind: 'success',
						text: '已清理 ' + removed.length + ' 条失效归档记录'
							+ (skippedLive.length > 0 ? '，跳过 ' + skippedLive.length + ' 条仍在内存中的会话' : '')
							+ (skippedUnreadable.length > 0 ? '，保留 ' + skippedUnreadable.length + ' 条未能确认日志已不存在的记录（不可读/需迁移）' : '')
							+ '。',
					});
					/* Dropping an archive entry makes its row visible again wherever the
					   sidebar still holds it: refresh the baseline in the same tick. */
					refreshSessions();
					load(true);
				}).catch((error) => {
					setNotice({ kind: 'error', text: '清理失效记录失败：' + String((error && error.message) || error) });
				}).then(() => setStaleBusy(false));
			};

			return { staleConfirm, staleBusy, staleResult, setStaleConfirm, setStaleResult, runPurgeStale };
		}

		// --- 六、归档列表主段（只做编排） -----------------------------------

		/**
		 * 设置页的「归档会话」主段。
		 *
		 * 这里只做三件事：组合各条流程的 hook、从列表数据派生卡片行、按固定顺序
		 * 渲染各面板（页头 → 工具条 → 各流程面板 → 列表）。业务规则都在 Host 或
		 * 被拆出的 hook / 渲染子组件里。
		 */
		function ArchivedSessionsSection(props) {
			const { remote, refreshSessions, sessionsSvc, workspacesSvc } = props;
			// 提示条是唯一跨流程共享的 UI 状态，因此留在主段；其余状态归各自流程。
			const [notice, setNotice] = React.useState(null);

			const { byId, archivedVersion } = useSessionStoreFeeds(sessionsSvc, workspacesSvc);
			const preview = useArchivePreview(remote);
			// 预览的 prunePreviews 交给列表加载：列表是唯一知道「哪些 id 离开了归档集」
			// 的地方，剪枝必须和同一次响应一起完成。
			const list = useArchiveList({ remote, archivedVersion, refreshSessions, prunePreviews: preview.prunePreviews });
			const deleteFlow = useSingleSessionActions({ remote, refreshSessions, load: list.load, setNotice, staleLabel: list.staleLabel });
			const bulk = useBulkDelete({ remote, refreshSessions, load: list.load, setNotice });
			const orphan = useOrphanScan({ remote, refreshSessions, load: list.load, setNotice });
			const stale = useStaleCleanup({ remote, refreshSessions, load: list.load, setNotice });

			const { items, staleLabel, phase, listError } = list;
			const { busy } = deleteFlow;

			const merged = items.map((item) => {
				const summary = byId ? byId[item.sessionId] : undefined;
				// A missing row displays the Host's label; before the first listing
				// arrives (or against an older Host) it falls back to the id, which
				// is also a confirmation candidate.
				const title = item.missing
					? (staleLabel || item.sessionId)
					: (summary && summary.displayTitle) || '无标题会话';
				const lastActiveAt = summary && typeof summary.updatedAt === 'number' ? summary.updatedAt : 0;
				return { ...item, title, lastActiveAt };
			});
			merged.sort((a, b) => (b.lastActiveAt - a.lastActiveAt) || String(a.title).localeCompare(String(b.title)));
			const anyBusy = busy !== null;

			const staleItems = merged.filter((item) => item.missing === true);
			const unreadableItems = merged.filter((item) => item.unreadable === true);
			// 全选跟随当前列表顺序（merged 已按最后活跃时间排好）。
			const selectAll = () => bulk.setSelectedIds(merged.map((item) => item.sessionId));

			return React.createElement('div', { className: 'as-section' },
				React.createElement('h2', { className: 'as-title' }, '归档会话'),
				React.createElement('p', { className: 'as-intro' },
					'管理已归档的会话：查看内容、恢复到原工作区，或彻底删除。' +
					'在侧边栏的会话菜单中选择「归档会话」即可归档。'),
				// 每条流程渲染自己的面板；主段只决定顺序。面板函数按 props 取值，
				// 所以这里用展开把该流程的 state + handlers 一次传下去。
				renderToolbar({ ...bulk, phase, merged, staleItems, staleBusy: stale.staleBusy,
					anyBusy, orphanBusy: orphan.orphanBusy, orphans: orphan.orphans, scanOrphans: orphan.scanOrphans, selectAll,
					setStaleResult: stale.setStaleResult, setStaleConfirm: stale.setStaleConfirm }),
				renderStaleConfirm({ ...stale, staleItems, unreadableItems }),
				renderStaleResult({ ...stale }),
				renderOrphanPanel({ ...orphan, confirmWord: CONFIRM_WORD }),
				renderOrphanResults({ ...orphan }),
				renderPendingQueueNotice({ pendingIds: list.pendingIds }),
				renderBulkPlan({ ...bulk, confirmWord: CONFIRM_WORD }),
				renderBulkResults({ ...bulk }),
				notice !== null && React.createElement('p', {
					className: 'as-notice ' + (notice.kind === 'success' ? 'as-notice-success' : 'as-notice-error'),
					role: notice.kind === 'success' ? 'status' : 'alert',
				}, notice.text),
				listError !== null && React.createElement('p', { className: 'as-notice as-notice-error', role: 'alert' }, listError),
				...renderSessionList({ ...preview, ...deleteFlow, ...bulk, phase, merged, anyBusy }),
			);
		}
		// --- 七、主段的命名渲染子组件（直接调用，元素树与拆分前一致） --------
		/**
		 * 孤儿扫描列表里的一行：勾选框 + id + 证据（可读性 / 事件数 / 内存状态 /
		 * 创建时间 / cwd / 父会话归属）。证据全部来自 Host 的扫描结果。
		 */
		function renderOrphanItem(entry, orphanSelected, onToggleSelected) {
			return React.createElement('li', { key: entry.sessionId, className: 'as-bulkItem' },
				React.createElement('input', {
					type: 'checkbox',
					className: 'as-check',
					checked: orphanSelected.includes(entry.sessionId),
					onChange: () => onToggleSelected(entry.sessionId),
				}),
				' ' + entry.sessionId,
				React.createElement('span', { className: 'as-hint' },
					' · ' + (entry.readable
						? '可读（' + (entry.eventCount === null ? '?' : entry.eventCount) + ' 个事件）'
						: '不可读 / 数据缺失')
					+ (entry.live ? ' · 仍在内存' : '')
					+ (entry.createdAt === null ? '' : ' · 创建于 ' + formatDateTime(entry.createdAt))
					+ (entry.cwd ? ' · ' + entry.cwd : '')
					+ (entry.parentSession
						? ' · 父会话 ' + String(entry.parentSession).slice(0, 22)
							+ (entry.parentAccounted === false ? '（父会话已不在任何工作区）' : '（父会话仍在）')
						: '')),
			);
		}

		/**
		 * 工具条：批量删除入口 + 批量模式下的选择工具栏 + 扫描孤儿 + 清理失效记录。
		 * 
		 * 它只在列表就绪后渲染；批量工具条只看 bulkMode（归档列表在批量模式里被清空，
		 * 也不能让「退出批量」消失）。孤儿不是归档会话，所以列表为空时扫描按钮仍在。
		 */
		function renderToolbar(props) {
			const { phase, merged, bulkMode, setBulkMode, bulkBusy, selectAll, clearSelected, selectedIds, openBulkDelete, bulkPlan, exitBulk, scanOrphans, orphanBusy, orphans, staleItems, staleBusy, anyBusy, setStaleResult, setStaleConfirm } = props;
			return phase === 'ready' && React.createElement('div', { className: 'as-bulkBar' },
				merged.length > 0 && !bulkMode && React.createElement('button', {
					type: 'button', className: 'as-btn', onClick: () => setBulkMode(true),
				}, '批量删除'),
				// The toolbar follows bulkMode alone: emptying the archive list from
				// inside bulk mode must never take 退出批量 away.
				bulkMode && React.createElement(React.Fragment, null,
					React.createElement('button', { type: 'button', className: 'as-btn', onClick: selectAll, disabled: bulkBusy }, '全选'),
					React.createElement('button', { type: 'button', className: 'as-btn', onClick: clearSelected, disabled: bulkBusy }, '清空'),
					React.createElement('span', { className: 'as-hint' }, '已选 ' + selectedIds.length + ' 项'),
					React.createElement('button', {
						type: 'button', className: 'as-btn as-btn-danger', onClick: openBulkDelete,
						disabled: bulkBusy || selectedIds.length === 0,
					}, bulkBusy && bulkPlan === null ? '准备中…' : '删除所选'),
					React.createElement('button', { type: 'button', className: 'as-btn', onClick: exitBulk, disabled: bulkBusy }, '退出批量'),
				),
				React.createElement('button', {
					type: 'button',
					className: 'as-btn',
					onClick: scanOrphans,
					disabled: orphanBusy,
					title: '找出「日志还在、但不属于任何工作区、也不在归档列表」的会话，并按可疑残留 / 子代理子会话 / 未分组普通会话分类',
				}, orphanBusy && orphans === null ? '扫描中…' : '扫描孤儿会话'),
				staleItems.length > 0 && !bulkMode && React.createElement('button', {
					type: 'button',
					className: 'as-btn',
					onClick: () => { setStaleResult(null); setStaleConfirm(true); },
					disabled: staleBusy || anyBusy,
					title: '这些归档记录指向的会话日志已经不存在：清理只移除失效记录本身，不会删除任何会话内容',
				}, '清理失效记录（' + staleItems.length + '）'),
			);
		}

		/**
		 * 失效归档记录的清理确认面板。
		 * 
		 * 列出的 id 不会照单全收：Host 会重新探测，跳过仍在内存的会话，并保留
		 * 「存在但读不了」的记录（所以这里额外说明那些行不在此列）。
		 */
		function renderStaleConfirm(props) {
			const { staleConfirm, staleItems, unreadableItems, staleBusy, setStaleConfirm, runPurgeStale } = props;
			return staleConfirm && React.createElement('div', { className: 'as-confirm as-bulkConfirm' },
				React.createElement('p', { className: 'as-warn' },
					'以下 ' + staleItems.length + ' 条归档记录指向的会话日志已经不存在（多半是删除后又被侧栏的残留行重新归档进来的）。'
					+ '清理只移除这些失效记录及其残留的工作区归属，不会删除任何会话内容；仍在内存中的会话会被跳过。'),
				unreadableItems.length > 0 && React.createElement('p', { className: 'as-hint' },
					'另有 ' + unreadableItems.length + ' 条归档记录的日志「存在但当前版本读不了」（需迁移或升级 DSH）：'
					+ '它们不在这里，清理也不会碰它们 —— 日志还在，摘掉归属只会把它变成孤儿。'),
				React.createElement('ul', { className: 'as-bulkList' },
					staleItems.slice(0, PANEL_ROW_LIMIT).map((item) => React.createElement('li', { key: item.sessionId, className: 'as-bulkItem' },
						item.sessionId,
						item.live && React.createElement('span', { className: 'as-tag as-tag-live' }, '仍在内存 · 跳过'),
					)),
				),
				staleItems.length > PANEL_ROW_LIMIT && React.createElement('p', { className: 'as-hint' },
					'…… 其余 ' + (staleItems.length - PANEL_ROW_LIMIT) + ' 条未展开'),
				React.createElement('div', { className: 'as-confirmRow' },
					React.createElement('button', {
						type: 'button', className: 'as-btn', onClick: () => setStaleConfirm(false), disabled: staleBusy,
					}, '取消'),
					React.createElement('button', {
						type: 'button', className: 'as-btn as-btn-danger', onClick: runPurgeStale, disabled: staleBusy,
					}, staleBusy ? '清理中…' : '确认清理'),
				),
			);
		}

		/**
		 * 失效记录清理的逐条结果（清理 / 跳过 / 保留三类）。
		 */
		function renderStaleResult(props) {
			const { staleResult, setStaleResult } = props;
			return staleResult !== null && React.createElement('div', { className: 'as-bulkResults' },
				React.createElement('p', { className: 'as-hint' },
					'失效记录清理结果：已清理 ' + staleResult.removed.length + ' 条'
					+ (staleResult.skippedLive.length > 0 ? '，跳过 ' + staleResult.skippedLive.length + ' 条（仍在内存）' : '')
					+ (staleResult.skippedUnreadable.length > 0 ? '，保留 ' + staleResult.skippedUnreadable.length + ' 条（日志不可读/未能确认已不存在）' : '')
					+ '。'),
				staleResult.removed.length > 0 && React.createElement('ul', { className: 'as-bulkList' },
					staleResult.removed.map((id) => React.createElement('li', { key: id, className: 'as-bulkItem' }, '✅ 已清理 ' + id)),
				),
				staleResult.skippedLive.length > 0 && React.createElement('ul', { className: 'as-bulkList' },
					staleResult.skippedLive.map((id) => React.createElement('li', { key: id, className: 'as-bulkItem' }, '⏭ 仍在内存，未清理 ' + id)),
				),
				staleResult.skippedUnreadable.length > 0 && React.createElement('ul', { className: 'as-bulkList' },
					staleResult.skippedUnreadable.map((id) => React.createElement('li', { key: id, className: 'as-bulkItem' }, '⏸ 日志不可读，已保留 ' + id)),
				),
				React.createElement('button', {
					type: 'button', className: 'as-btn', onClick: () => setStaleResult(null),
				}, '收起结果'),
			);
		}

		/**
		 * 孤儿扫描面板：三类候选分组、逐条证据、确认门。
		 * 
		 * 分组只是展示；勾选与确认词只决定「提交哪些 id」和「是否允许提交」，
		 * 真正的删除策略仍在 Host 的 purgeOrphans。
		 */
		function renderOrphanPanel(props) {
			const { orphans, orphanGroups, orphanSelected, orphanAck, setOrphanAck, orphanWord, setOrphanWord, orphanBusy, setOrphans, runPurgeOrphans, toggleOrphan, confirmWord } = props;
			const renderItem = (entry) => renderOrphanItem(entry, orphanSelected, toggleOrphan);
			return orphans !== null && React.createElement('div', { className: 'as-confirm as-bulkConfirm' },
				React.createElement('p', { className: 'as-hint' },
					'「孤儿」的判定 = 日志还在 ∧ 不属于任何工作区 ∧ 不在归档列表。它会把三类完全不同的东西都捞出来，所以分开展示：'),
				React.createElement('p', { className: 'as-warn' },
					'扫描了 ' + orphans.scanned + ' 个会话，候选 ' + orphans.items.length + ' 个：'
					+ orphanGroups.map((group) => group.label + ' ' + group.items.length).join(' · ') + '。'),
				orphans.items.length === 0 && React.createElement('p', { className: 'as-hint' }, '没有候选会话。'),
				orphanGroups.filter((group) => group.items.length > 0).map((group) =>
					React.createElement('div', { key: group.kind },
						React.createElement('p', { className: 'as-groupHead' }, group.label + '（' + group.items.length + '）'),
						React.createElement('p', { className: 'as-hint' }, group.note),
						React.createElement('ul', { className: 'as-bulkList' }, group.items.map(renderItem)),
					)),
				orphans.items.length > 0 && React.createElement(React.Fragment, null,
					React.createElement('label', { className: 'as-bulkAck' },
						React.createElement('input', {
							type: 'checkbox', checked: orphanAck,
							onChange: (event) => setOrphanAck(event.target.checked),
						}),
						'我知道清理不可恢复',
					),
					React.createElement('input', {
						className: 'as-input', value: orphanWord,
						placeholder: '输入「' + confirmWord + '」以确认清理',
						onChange: (event) => setOrphanWord(event.target.value),
					}),
					React.createElement('div', { className: 'as-confirmRow' },
						React.createElement('button', {
							type: 'button', className: 'as-btn', onClick: () => setOrphans(null), disabled: orphanBusy,
						}, '关闭'),
						React.createElement('button', {
							type: 'button', className: 'as-btn as-btn-danger', onClick: runPurgeOrphans,
							disabled: orphanBusy || !orphanAck || orphanWord.trim() !== confirmWord || orphanSelected.length === 0,
						}, orphanBusy ? '清理中…' : '清理所选（' + orphanSelected.length + '）'),
					),
				),
			);
		}

		/**
		 * 孤儿清理的逐条结果（已清除 / 待删除 / 失败 / 跳过）。
		 */
		function renderOrphanResults(props) {
			const { orphanResults, setOrphanResults } = props;
			return orphanResults !== null && React.createElement('div', { className: 'as-bulkResults' },
				React.createElement('p', { className: 'as-hint' }, '孤儿清理结果：'),
				React.createElement('ul', { className: 'as-bulkList' },
					orphanResults.results.map((row) => React.createElement('li', { key: row.sessionId, className: 'as-bulkItem' },
						(row.status === 'deleted' ? '✅ 已清除 '
							: row.status === 'pending' ? '⏳ 待删除 '
								: row.status === 'failed' ? '❌ 失败 ' : '⏭ 跳过 ') + row.sessionId,
						row.reason ? React.createElement('span', { className: 'as-hint' }, ' —— ' + row.reason) : null,
					)),
				),
				React.createElement('button', {
					type: 'button', className: 'as-btn', onClick: () => setOrphanResults(null),
				}, '收起结果'),
			);
		}

		/**
		 * 待删除队列提示：会话仍在内存，退出内存后自动完成（最迟下次重启）。
		 */
		function renderPendingQueueNotice(props) {
			const { pendingIds } = props;
			return Array.isArray(pendingIds) && pendingIds.length > 0 && React.createElement('p', { className: 'as-hint' },
				'待删除队列：' + pendingIds.length + ' 个会话（仍在内存中，退出内存后自动完成，最迟下次重启 DSH）。');
		}

		/**
		 * 批量删除确认面板：逐条标题、三种级联模式、勾选 + 确认词门。
		 * 
		 * 批次内容与默认模式来自 Host 的 planDelete（items 里已带上子会话计数），
		 * 这里不重新算级联范围。
		 */
		function renderBulkPlan(props) {
			const { bulkPlan, cascadeMode, setCascadeMode, bulkAck, setBulkAck, bulkWord, setBulkWord, bulkBusy, setBulkPlan, runBulkDelete, confirmWord } = props;
			return bulkPlan !== null && React.createElement('div', { className: 'as-confirm as-bulkConfirm' },
				React.createElement('p', { className: 'as-warn', role: 'alert' },
					'批量删除不可恢复：以下 ' + bulkPlan.items.length + ' 个会话的日志文件将被永久删除'
					+ (bulkPlan.items.some((entry) => entry.missing) ? '（其中失效记录没有日志可删，只移除记录本身）' : '') + '。'),
				bulkPlan.items.some((entry) => entry.unreadable) && React.createElement('p', { className: 'as-hint' },
					'日志存在但当前版本读不了的会话会被跳过（需迁移/升级 DSH）：只删记录会把日志留成孤儿。'),
				React.createElement('ul', { className: 'as-bulkList' },
					bulkPlan.items.slice(0, PANEL_ROW_LIMIT).map((entry) => React.createElement('li', { key: entry.sessionId, className: 'as-bulkItem' },
						entry.title,
						entry.missing && React.createElement('span', { className: 'as-tag as-tag-stale' }, '日志已不存在'),
						entry.unreadable && React.createElement('span', { className: 'as-tag as-tag-live' }, '不可读 · 跳过'),
						entry.formatStatus === 'migration-required' && React.createElement('span', { className: 'as-tag' }, '待迁移'),
						entry.live && React.createElement('span', { className: 'as-tag as-tag-live' }, '仍在内存'),
						entry.internalCount > 0 && React.createElement('span', { className: 'as-hint' }, ' · 子代理子会话 ' + entry.internalCount + ' 个'),
						entry.forkCount > 0 && React.createElement('span', { className: 'as-hint' }, ' · 我的 fork 子会话 ' + entry.forkCount + ' 个'),
						entry.liveChildCount > 0 && React.createElement('span', { className: 'as-hint' }, ' · 运行中子会话 ' + entry.liveChildCount + ' 个（跳过）'),
					)),
				),
				bulkPlan.items.length > PANEL_ROW_LIMIT && React.createElement('p', { className: 'as-hint' },
					'…… 其余 ' + (bulkPlan.items.length - PANEL_ROW_LIMIT) + ' 个未展开'),
				React.createElement('div', { className: 'as-bulkModes' },
					[
						['keep', '仅删所选会话（保留全部子会话）'],
						['classified', '同时删除子代理子会话（默认：我自己 fork 的保留）'],
						['all', '全部级联（含我自己 fork 的子会话）'],
					].map((pair) => React.createElement('label', { key: pair[0], className: 'as-bulkMode' },
						React.createElement('input', {
							type: 'radio', name: 'as-cascade', checked: cascadeMode === pair[0],
							onChange: () => setCascadeMode(pair[0]),
						}), pair[1])),
				),
				React.createElement('label', { className: 'as-bulkAck' },
					React.createElement('input', {
						type: 'checkbox', checked: bulkAck,
						onChange: (event) => setBulkAck(event.target.checked),
					}),
					'我知道这些会话不可恢复',
				),
				React.createElement('input', {
					className: 'as-input', value: bulkWord,
					placeholder: '输入「' + confirmWord + '」以确认',
					onChange: (event) => setBulkWord(event.target.value),
				}),
				React.createElement('div', { className: 'as-confirmRow' },
					React.createElement('button', {
						type: 'button', className: 'as-btn', onClick: () => setBulkPlan(null), disabled: bulkBusy,
					}, '取消'),
					React.createElement('button', {
						type: 'button', className: 'as-btn as-btn-danger', onClick: runBulkDelete,
						disabled: bulkBusy || !bulkAck || bulkWord.trim() !== confirmWord,
					}, bulkBusy ? '删除中…' : '确认批量删除'),
				),
			);
		}

		/**
		 * 批量删除的逐条结果（含连带删除的子会话数）。
		 */
		function renderBulkResults(props) {
			const { bulkResults, setBulkResults } = props;
			return bulkResults !== null && React.createElement('div', { className: 'as-bulkResults' },
				React.createElement('p', { className: 'as-hint' }, '逐条结果：'),
				React.createElement('ul', { className: 'as-bulkList' },
					bulkResults.results.map((row) => React.createElement('li', { key: row.sessionId, className: 'as-bulkItem' },
						(row.status === 'deleted' ? '✅ 已删除 '
							: row.status === 'pending' ? '⏳ 待删除 '
								: row.status === 'failed' ? '❌ 失败 ' : '⏭ 跳过 ') + row.sessionId,
						row.reason !== undefined && row.reason !== null && row.reason !== ''
							&& React.createElement('span', { className: 'as-hint' }, ' —— ' + row.reason),
						Array.isArray(row.deletedChildren) && row.deletedChildren.length > 0
							&& React.createElement('span', { className: 'as-hint' }, '（连带子会话 ' + row.deletedChildren.length + ' 个）'),
					)),
				),
				React.createElement('button', {
					type: 'button', className: 'as-btn', onClick: () => setBulkResults(null),
				}, '收起结果'),
			);
		}

		/**
		 * 列表区：加载态 / 空态 / 卡片列表。
		 * 
		 * 卡片把「显示什么」交给 SessionCard，把「点下去做什么」交回主段传下来的
		 * handlers；列表本身不持有状态。
		 */
		function renderSessionList(props) {
			const { phase, merged, bulkMode, selectedIds, toggleSelected, expandedId, previews, confirmingId, busy, anyBusy, togglePreview, restore, startDelete, cancelDelete, confirmDelete, forceDelete, cascadeDelete, childrenAck, deleteInput, confirmHint, setDeleteInput } = props;
			// 列表区是三个并列的子元素（加载 / 空 / 卡片列表），返回数组由主段展开，
			// 这样 createElement 的 children 顺序与拆分前完全一致。
			return [
			phase === 'loading' && React.createElement('p', { className: 'as-loading' }, '正在加载…'),
			phase === 'ready' && merged.length === 0 && React.createElement('p', { className: 'as-empty' },
				'还没有已归档的会话。'),
			phase === 'ready' && merged.length > 0 && React.createElement('ul', { className: 'as-list' },
				merged.map((item) => React.createElement(SessionCard, {
					key: item.sessionId,
					item,
					bulkMode,
					selected: selectedIds.includes(item.sessionId),
					onToggleSelected: toggleSelected,
					expanded: expandedId === item.sessionId,
					preview: previews[item.sessionId],
					confirming: confirmingId === item.sessionId,
					busy,
					disabled: anyBusy,
					onTogglePreview: togglePreview,
					onRestore: restore,
					onStartDelete: startDelete,
					onCancelDelete: cancelDelete,
					onConfirmDelete: confirmDelete,
					onForceDelete: forceDelete,
					onCascadeDelete: cascadeDelete,
					childrenAck: childrenAck !== null && childrenAck.id === item.sessionId ? childrenAck : null,
					deleteInput,
					deleteHint: confirmHint,
					onDeleteInputChange: setDeleteInput,
				}))),
			];
		}

		// --- 八、入口 apply() ------------------------------------------------
		async function apply(ctx) {
			const slots = ctx.get("slots");
			if (slots === undefined) return;

			// Fiber-owned cleanup: the runner disposes these on HMR reload /
			// plugin removal.
			ctx.effect(function installCss() {
				return insertCss(CSS);
			});

			// This apply() awaits $mount, and Cordis refuses `effect()` on a fiber
			// that was disposed meanwhile (INACTIVE_EFFECT) — the rejection would
			// escape as an unhandled error. `ctx.fiber.uid` is null after disposal
			// (documented), so register through this guard and let the caller clean
			// up anything that was created after the await.
			function fiberActive() {
				const fiber = ctx.fiber;
				return fiber === undefined || fiber === null || fiber.uid !== null;
			}
			function effectIfActive(execute) {
				if (!fiberActive()) return false;
				try {
					ctx.effect(execute);
					return true;
				} catch (error) {
					if (error && error.code === "INACTIVE_EFFECT") return false;
					throw error;
				}
			}
			function disposeQuietly(dispose) {
				try { if (typeof dispose === "function") dispose(); } catch (err) {}
			}

			// Mount the remote namespace BEFORE registering UI so section calls
			// resolve immediately.
			let disposeMount = null;
			try {
				disposeMount = await ctx.remote.$mount(CONTRIBUTION);
			} catch (err) {
				console.error("[dsh-archived-sessions] remote namespace mount failed:", err);
				return;
			}
			// A reload during the await means the owned effect below never runs; the
			// namespace must then be disposed immediately instead of leaking.
			const mountOwned = effectIfActive(function ownMount() {
				return () => disposeQuietly(disposeMount);
			});
			if (!mountOwned) {
				disposeQuietly(disposeMount);
				return;
			}

			// Remote namespace methods resolve to { ok, value } envelopes; unwrap
			// them before the UI consumes the results (mirrors the file-explorer
			// pattern). Never access `ctx.remote.archivedSessions` as a property —
			// that path resolves through the caller fiber's ancestry and throws for
			// a namespace mounted by this very entry; `ctx.get()` reads the shared
			// store directly.
			function unwrap(result) {
				if (result && result.ok === true) return result.value;
				const error = result && result.error;
				throw new Error((error && error.message) || "archivedSessions remote call failed");
			}
			function call(method) {
				const args = Array.prototype.slice.call(arguments, 1);
				return Promise.resolve().then(() => {
					const ns = ctx.get("remote.archivedSessions");
					if (ns === undefined) throw new Error("archivedSessions namespace unavailable");
					return ns[method].apply(ns, args);
				}).then(unwrap);
			}
			function remote() {
				return {
					list: () => call("list"),
					preview: (sessionId) => call("preview", sessionId),
					restore: (sessionId) => call("restore", sessionId),
					deleteSession: (sessionId, titleConfirm, displayedTitle, allowChildren, cascadeChildren) => call("deleteSession", sessionId, titleConfirm, displayedTitle, allowChildren, cascadeChildren),
					planDelete: (sessionIds) => call("planDelete", sessionIds),
					deleteSessions: (sessionIds, cascadeMode, confirmWord) => call("deleteSessions", sessionIds, cascadeMode, confirmWord),
					scanOrphans: () => call("scanOrphans"),
					purgeOrphans: (sessionIds, confirmWord) => call("purgeOrphans", sessionIds, confirmWord),
					purgeStaleRecords: () => call("purgeStaleRecords")
				};
			}

			function refreshSessions() {
				const sessionsSvc = ctx.get("sessions");
				if (sessionsSvc && typeof sessionsSvc.refresh === "function") {
					try {
						sessionsSvc.refresh().catch((error) => console.error("归档会话：刷新会话列表失败", error));
					} catch (error) {
						console.error("归档会话：刷新会话列表失败", error);
					}
				}
			}

			// Reactive feeds for the section (see the useSyncExternalStore calls in
			// useSessionStoreFeeds: the settings shell hands a section only { close }).
			const sessionsSvc = ctx.get("sessions");
			const workspacesSvc = ctx.get("workspaces");

			// Register the settings section last (after the await): the guard skips
			// the registration when the fiber was disposed meanwhile.
			effectIfActive(function installSection() {
				return slots.inject("settings.section", () => slots.register(
					{ name: "settings.section", id: "archived-sessions", order: 25, label: "归档会话" },
					(props) => React.createElement(ArchivedSessionsSection, {
						...props,
						remote,
						refreshSessions,
						sessionsSvc,
						workspacesSvc,
					}),
				));
			});
		}

		const inject = ["slots", "remote", "sessions", "workspaces"];
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
