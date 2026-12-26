/* DSH PRW real-time right-sidebar progress view (plain React via host module table). */
window.__ModuleLoader__.load({
  id: 'dsh-pjw',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useCallback } = React;

    const api = {
      async getTasks(sessionId) {
        const q = sessionId ? '?sessionId=' + encodeURIComponent(sessionId) : '';
        const r = await fetch('/api/prw-progress/tasks' + q, { credentials: 'same-origin', cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j.tasks || [];
      },
      async getTask(id, sessionId) {
        const q = '?id=' + encodeURIComponent(id) + (sessionId ? '&sessionId=' + encodeURIComponent(sessionId) : '');
        const r = await fetch('/api/prw-progress/task' + q, { credentials: 'same-origin', cache: 'no-store' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      },
      async appendLog(payload) {
        const r = await fetch('/api/prw-progress/log', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      },
      async setFreePrw(id, sessionId, enabled) {
        const r = await fetch('/api/prw-progress/free-prw', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, sessionId, enabled }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      },
      async saveReviewRules(id, sessionId, rules) {
        const r = await fetch('/api/prw-progress/review-rules', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, sessionId, rules }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      },
    };

    const COL = {
      text: 'var(--dsw-alias-label-primary)',
      muted: 'var(--dsw-alias-label-secondary)',
      bg: 'var(--dsw-alias-bg-base)',
      layer: 'var(--dsw-alias-bg-layer-1)',
      layer2: 'var(--dsw-alias-bg-layer-2)',
      border: 'var(--dsw-alias-border-l1)',
      brand: 'var(--dsw-alias-brand-primary)',
      success: 'var(--dsw-alias-state-success-primary)',
      error: 'var(--dsw-alias-state-error-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
    };
    const smallBtn = { font: 'inherit', fontSize: '12px', color: COL.text, background: COL.layer2, border: '1px solid ' + COL.border, borderRadius: '6px', padding: '3px 8px', cursor: 'pointer' };

    function ProgressPanel(props) {
      const sid = props && props.sessionId ? props.sessionId : '';
      const [tasks, setTasks] = useState([]);
      const [selected, setSelected] = useState('');
      const [data, setData] = useState(null);
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(true);
      const [form, setForm] = useState({ actor: 'Lead', type: 'decision', message: '', evidence: '' });
      const [saving, setSaving] = useState(false);
      const [rulesText, setRulesText] = useState('');
      const [rulesFor, setRulesFor] = useState('');
      const [rulesSaved, setRulesSaved] = useState(false);

      const loadTasks = useCallback(async () => {
        try {
          const ts = await api.getTasks(sid);
          setTasks(ts);
          setError('');
          setSelected(prev => (prev && ts.some(t => t.id === prev)) ? prev : (ts[0]?.id || ''));
        } catch (e) { setError(String(e.message || e)); }
        finally { setLoading(false); }
      }, [sid]);

      const loadSelected = useCallback(async (id) => {
        if (!id) { setData(null); return; }
        try {
          const d = await api.getTask(id, sid);
          setData(prev => (prev && prev.id === d.id && JSON.stringify(prev) === JSON.stringify(d)) ? prev : d);
          setError('');
        } catch (e) { setError(String(e.message || e)); }
      }, [sid]);

      useEffect(() => { loadTasks(); const t = setInterval(loadTasks, 5000); return () => clearInterval(t); }, [loadTasks]);
      useEffect(() => { loadSelected(selected); if (!selected) return; const t = setInterval(() => loadSelected(selected), 5000); return () => clearInterval(t); }, [selected, loadSelected]);
      useEffect(() => {
        if (data && data.id !== rulesFor) {
          setRulesText(data.reviewRules || '');
          setRulesFor(data.id);
          setRulesSaved(false);
        }
      }, [data, rulesFor]);

      async function submitLog(ev) {
        ev.preventDefault();
        if (!selected || !form.message.trim()) return;
        setSaving(true); setError('');
        try {
          await api.appendLog({ id: selected, sessionId: sid, actor: form.actor, type: form.type, message: form.message, evidence: form.evidence });
          setForm(f => ({ ...f, message: '', evidence: '' }));
          await loadSelected(selected);
        } catch (e) { setError(String(e.message || e)); }
        finally { setSaving(false); }
      }

      async function toggleFreePrw(enabled) {
        if (!selected) return;
        setSaving(true); setError('');
        try { await api.setFreePrw(selected, sid, enabled); await loadSelected(selected); }
        catch (e) { setError(String(e.message || e)); }
        finally { setSaving(false); }
      }

      async function saveRules(ev) {
        ev.preventDefault();
        if (!selected) return;
        setSaving(true); setError(''); setRulesSaved(false);
        try { await api.saveReviewRules(selected, sid, rulesText); setRulesSaved(true); await loadSelected(selected); }
        catch (e) { setError(String(e.message || e)); }
        finally { setSaving(false); }
      }

      const s = data?.status;
      const pct = s ? Math.max(0, Math.min(100, Number(s.percent) || 0)) : 0;
      const logs = data?.log ? [...data.log].reverse() : [];

      const selectStyle = { maxWidth: '100%', minWidth: 0, flex: '1 1 180px', background: COL.layer2, color: COL.text, border: '1px solid ' + COL.border, borderRadius: '6px', padding: '4px 6px', font: 'inherit', fontSize: '12px' };
      const boxStyle = { background: COL.layer, border: '1px solid ' + COL.border, borderRadius: '10px', padding: '10px', margin: '8px 0' };
      const inputStyle = { ...selectStyle, flex: '1 1 120px', width: '100%', boxSizing: 'border-box' };

      return h('div', { style: { padding: '10px', color: COL.text, fontSize: '13px', lineHeight: 1.55, height: '100%', overflowY: 'auto', background: COL.bg, boxSizing: 'border-box' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('strong', { style: { fontSize: '15px', flex: '1 1 auto' } }, 'PRW 项目进度'),
          h('button', { style: smallBtn, title: '立即刷新', onClick: () => { loadTasks(); loadSelected(selected); } }, '刷新')
        ),
        h('div', { style: { color: COL.muted, fontSize: '12px', marginTop: '2px' } }, '每 5 秒自动刷新 · 监控线实时视图'),
        error ? h('div', { role: 'alert', style: { color: COL.error, margin: '8px 0', whiteSpace: 'pre-wrap' } }, error) : null,
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', margin: '10px 0 4px', flexWrap: 'wrap' } },
          h('span', { style: { color: COL.muted, fontSize: '12px' } }, '项目'),
          tasks.length ? h('select', { value: selected, onChange: e => setSelected(e.target.value), style: selectStyle, 'aria-label': '选择 PRW 项目' },
            tasks.map(t => h('option', { key: t.id, value: t.id }, `${t.title} · ${t.stage} · ${t.percent}%`))
          ) : h('span', { style: { color: COL.muted, fontSize: '12px' } }, loading ? '加载中…' : '暂无带 status.json 的任务')
        ),
        !tasks.length && !loading ? h('div', { style: { ...boxStyle, color: COL.muted } }, '让 Lead 在任务目录建立 status.json（参考 templates/status.example.json），这里会自动出现。') : null,
        s ? h('div', null,
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', margin: '4px 0 6px', fontSize: '12px' } },
            h('label', { style: { display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' } },
              h('input', { type: 'checkbox', role: 'switch', checked: s.freePrw === true, disabled: saving, onChange: e => toggleFreePrw(e.target.checked), 'aria-label': '免费 PRW 开关' }),
              h('span', { style: { fontWeight: 600 } }, '免费 PRW')
            ),
            h('span', { style: { color: s.freePrw === true ? COL.success : COL.muted } },
              s.freePrw === true ? '免费优先' : '默认模型')
          ),
          h('div', { style: boxStyle },
            h('div', { style: { fontWeight: 700, fontSize: '14px', wordBreak: 'break-word' } }, s.title || selected),
            h('div', { style: { display: 'flex', justifyContent: 'space-between', color: COL.muted, fontSize: '12px', margin: '3px 0' } }, h('span', null, '阶段：' + (s.stage || '—')), h('span', null, pct + '%')),
            h('div', { style: { height: '10px', background: COL.layer2, borderRadius: '99px', overflow: 'hidden' } }, h('div', { style: { height: '100%', width: pct + '%', background: COL.brand, transition: 'width .2s' } })),
            s.current ? h('div', { style: { marginTop: '7px' } }, h('b', null, '当前：'), s.current) : null,
            s.next ? h('div', { style: { color: COL.muted } }, h('b', null, '下一步：'), s.next) : null,
            s.blockers && s.blockers.length ? h('div', { style: { color: COL.warn, marginTop: '5px' } }, '阻塞：' + s.blockers.join('；')) : null
          ),
          s.blocks && s.blocks.length ? h('div', { style: boxStyle },
            h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, '任务块'),
            h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' } },
              h('thead', null, h('tr', null, ['ID','状态','%','负责'].map(x => h('th', { key: x, style: { textAlign: 'left', color: COL.muted, fontWeight: 500, padding: '2px 4px' } }, x)))),
              h('tbody', null, s.blocks.map(b => h('tr', { key: b.id },
                h('td', { style: { padding: '2px 4px', borderTop: '1px solid ' + COL.border } }, b.id),
                h('td', { style: { padding: '2px 4px', borderTop: '1px solid ' + COL.border } }, b.state),
                h('td', { style: { padding: '2px 4px', borderTop: '1px solid ' + COL.border } }, b.percent ?? ''),
                h('td', { style: { padding: '2px 4px', borderTop: '1px solid ' + COL.border } }, b.owner || '')
              )))
            )
          ) : null,
          h('form', { onSubmit: submitLog, style: boxStyle },
            h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, '记一条项目日志'),
            h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap', marginBottom: '5px' } },
              h('input', { value: form.actor, onChange: e => setForm({ ...form, actor: e.target.value }), placeholder: '角色', 'aria-label': '日志角色', style: { ...inputStyle, flex: '0 1 80px' } }),
              h('select', { value: form.type, onChange: e => setForm({ ...form, type: e.target.value }), 'aria-label': '日志类型', style: { ...inputStyle, flex: '0 1 105px' } },
                ['project','stage','task','review','model','watchdog','issue','decision','feedback'].map(x => h('option', { key: x, value: x }, x))
              )
            ),
            h('input', { value: form.message, onChange: e => setForm({ ...form, message: e.target.value }), placeholder: '发生了什么？', 'aria-label': '日志内容', required: true, style: { ...inputStyle, width: '100%', marginBottom: '5px', flex: '1 1 100%', boxSizing: 'border-box' } }),
            h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
              h('input', { value: form.evidence, onChange: e => setForm({ ...form, evidence: e.target.value }), placeholder: '证据路径（可选）', 'aria-label': '证据', style: { ...inputStyle, flex: '1 1 120px' } }),
              h('button', { type: 'submit', disabled: saving || !form.message.trim(), style: { ...smallBtn, opacity: saving ? .6 : 1 } }, saving ? '记录中…' : '记录')
            )
          ),
          h('form', { onSubmit: saveRules, style: boxStyle },
            h('label', { htmlFor: 'prw-review-rules', style: { fontWeight: 600, display: 'block', marginBottom: '4px' } }, '自定义 Review 规则（本项目）'),
            h('textarea', {
              id: 'prw-review-rules', value: rulesText, onChange: e => { setRulesText(e.target.value); setRulesSaved(false); },
              rows: 5, placeholder: '每行一条。只能加严，不可放宽 PLAN-FROZEN、官方手册或安全底线。',
              style: { ...inputStyle, width: '100%', minHeight: '84px', resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.45, boxSizing: 'border-box' },
            }),
            h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', marginTop: '5px', flexWrap: 'wrap' } },
              h('button', { type: 'submit', disabled: saving, style: smallBtn }, '保存 Review 规则'),
              rulesSaved ? h('span', { style: { color: COL.success, fontSize: '12px' } }, '已保存') : h('span', { style: { color: COL.muted, fontSize: '11px' } }, '保存到 REVIEW-RULES.md')
            )
          ),
          h('div', { style: boxStyle },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('span', { style: { fontWeight: 600 } }, '项目日志'), h('span', { style: { color: COL.muted, fontSize: '11px' } }, `${logs.length} 条`)),
            logs.length ? h('ul', { style: { listStyle: 'none', padding: 0, margin: '5px 0 0', maxHeight: '260px', overflowY: 'auto' } },
              logs.map((e, i) => h('li', { key: i, style: { padding: '5px 0', borderTop: i ? '1px solid ' + COL.border : 'none', fontSize: '12px' } },
                h('div', { style: { color: COL.muted } }, e.ts + ' · ' + e.actor + ' · ' + e.type),
                h('div', { style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, e.message),
                e.evidence ? h('div', { style: { color: COL.muted, fontSize: '11px' } }, '↳ ' + e.evidence) : null
              ))
            ) : h('div', { style: { color: COL.muted, fontSize: '12px', marginTop: '4px' } }, '暂无日志')
          )
        ) : null
      );
    }

    return {
      inject: ['slots', 'sidebarRightTabs', 'sidebarRight'],
      apply(ctx) {
        function HeaderButton() {
          return h('button', {
            type: 'button',
            title: '打开 PRW 项目进度侧边栏',
            onClick: () => ctx.sidebarRight.openTab('prw-progress'),
            style: { font: 'inherit', fontSize: '12px', padding: '2px 9px', border: '1px solid currentColor', borderRadius: '7px', background: 'transparent', color: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap' },
          }, 'PRW 进度');
        }
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: 'dsh-pjw:progress',
          kind: 'prw-progress',
          title: () => 'PRW 进度',
        }));
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: 'dsh-pjw:progress',
        }, ProgressPanel));
        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions', id: 'prw-progress-open', order: 50, label: 'PRW 进度',
        }, HeaderButton));
      },
    };
  },
});
