// 화면과 테스트가 함께 쓰는 계산. 시간 단위는 전부 분, 날짜 기준은 Asia/Seoul.
export const TZ = 'Asia/Seoul';
export const seoulDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

// <input type="datetime-local"> 값은 서울 시각으로 해석한다 (브라우저 시간대와 무관).
export const seoulToISO = (local) => new Date(`${local}:00+09:00`).toISOString();
export const isoToSeoulInput = (iso) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' })
    .format(new Date(iso)).replace(' ', 'T');

export const activeCompletion = (completions, taskId) =>
  completions.find((c) => c.task_id === taskId && !c.reverted_at);

const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

// 집계 값마다 근거 기록 배열을 그대로 돌려준다. 화면의 숫자 = 배열 길이 또는 합.
export function review({ planId, tasks, executions, completions, today = seoulDate() }) {
  const planned = tasks.filter((t) => t.plan_id === planId && !t.deleted_at);
  const done = planned.filter((t) => activeCompletion(completions, t.id));
  const late = planned.filter((t) => !done.includes(t) && t.due_date && t.due_date < today);
  const ids = new Set(planned.map((t) => t.id));
  const runs = executions.filter((e) => ids.has(e.task_id));
  const blocked = planned.filter((t) => runs.some((e) => e.task_id === t.id && e.blocker?.trim()));
  const estimated = sum(planned, 'estimated_minutes');
  const actual = sum(runs, 'actual_minutes');
  return { planned, done, late, blocked, runs, estimated, actual, diff: actual - estimated };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const by = {
  due: (a, b) => cmp(a.due_date || '9999-12-31', b.due_date || '9999-12-31'),
  priority: (a, b) => a.priority - b.priority,
  estimate: (a, b) => b.estimated_minutes - a.estimated_minutes,
  created: (a, b) => cmp(a.created_at, b.created_at),
};
export const SORTS = {
  due: { label: '마감일 빠른 순', chain: ['due', 'priority', 'created'] },
  priority: { label: '우선순위 높은 순', chain: ['priority', 'due', 'created'] },
  estimate: { label: '예상 시간 긴 순', chain: ['estimate', 'due', 'created'] },
  created: { label: '만든 순', chain: ['created'] },
};
const NAMES = { due: '마감일', priority: '우선순위', estimate: '예상 시간', created: '만든 시각' };
export const sortRule = (key) => SORTS[key].chain.map((k) => NAMES[k]).join(', 그다음 ') + ' (같으면 ID)';

export const sortTasks = (tasks, key) =>
  [...tasks].sort((a, b) => {
    for (const k of SORTS[key].chain) {
      const r = by[k](a, b);
      if (r) return r;
    }
    return cmp(a.id, b.id);
  });

export function filterTasks(tasks, completions, { q = '', status = 'all', priority = '', tag = '' }) {
  const needle = q.trim().toLowerCase();
  return tasks.filter((t) => {
    const done = !!activeCompletion(completions, t.id);
    return (!needle || `${t.title} ${t.tags.join(' ')}`.toLowerCase().includes(needle))
      && (status === 'all' || (status === 'done') === done)
      && (!priority || t.priority === Number(priority))
      && (!tag || t.tags.includes(tag));
  });
}

export const parseTags = (s) =>
  [...new Set(s.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 10);

export const minutes = (n) => {
  const a = Math.abs(n);
  const h = Math.floor(a / 60);
  const m = a % 60;
  return `${n < 0 ? '-' : ''}${h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`}`;
};
