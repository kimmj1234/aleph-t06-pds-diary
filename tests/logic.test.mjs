import test from 'node:test';
import assert from 'node:assert/strict';
import { review, sortTasks, filterTasks, parseTags, seoulDate, seoulToISO, isoToSeoulInput, minutes } from '../logic.js';

const task = (id, extra) => ({
  id, plan_id: 'p', title: id, tags: [], priority: 2, estimated_minutes: 60,
  due_date: null, deleted_at: null, created_at: `2026-12-07T0${id.slice(-1)}:00:00Z`, ...extra,
});
const tasks = [
  task('t1', { due_date: '2026-12-01' }),                 // 지연
  task('t2', { due_date: '2026-12-01' }),                 // 마감 지났지만 완료
  task('t3', { due_date: '2026-12-07', priority: 1 }),    // 오늘 마감 = 지연 아님
  task('t4', { deleted_at: '2026-12-07T00:00:00Z' }),     // 삭제
  task('t5', { plan_id: 'other' }),
];
const executions = [
  { task_id: 't1', actual_minutes: 30, blocker: '권한 대기' },
  { task_id: 't1', actual_minutes: 20, blocker: '다시 대기' },
  { task_id: 't2', actual_minutes: 90, blocker: '  ' },
  { task_id: 't4', actual_minutes: 999, blocker: '삭제된 일' },
];
const completions = [{ task_id: 't2', reverted_at: null }, { task_id: 't3', reverted_at: '2026-12-07T01:00:00Z' }];

test('C28~C32 회고 집계', () => {
  const r = review({ planId: 'p', tasks, executions, completions, today: '2026-12-07' });
  assert.deepEqual(
    [r.planned.length, r.done.length, r.late.length, r.blocked.length, r.estimated, r.actual, r.diff],
    [3, 1, 1, 1, 180, 140, -40]);
});

test('C32 데이터가 없으면 0', () => {
  const r = review({ planId: 'none', tasks, executions, completions });
  assert.deepEqual([r.planned.length, r.estimated, r.actual, r.diff], [0, 0, 0, 0]);
});

test('C20 정렬은 입력 순서와 무관하게 같고 동률은 보조 기준', () => {
  const ids = (a) => sortTasks(a, 'due').map((t) => t.id);
  assert.deepEqual(ids(tasks), ids([...tasks].reverse()));
  assert.deepEqual(ids(tasks.slice(0, 3)), ['t1', 't2', 't3']);
  assert.equal(sortTasks(tasks, 'priority')[0].id, 't3');
});

test('C18 C19 검색과 필터', () => {
  const list = [task('t1', { title: '디자인 검증', tags: ['ui'] }), task('t2', { priority: 1 })];
  assert.equal(filterTasks(list, completions, { q: 'UI' })[0].id, 't1');
  assert.equal(filterTasks(list, completions, { status: 'done' })[0].id, 't2');
  assert.equal(filterTasks(list, completions, { priority: '1', status: 'open' }).length, 0);
  assert.equal(filterTasks(list, completions, { tag: 'ui' }).length, 1);
});

test('태그, 서울 시간, 분 표기', () => {
  assert.deepEqual(parseTags(' #a, b ,a,, '), ['a', 'b']);
  assert.equal(seoulDate(new Date('2026-12-06T15:00:00Z')), '2026-12-07');
  assert.equal(seoulToISO('2026-12-07T00:30'), '2026-12-06T15:30:00.000Z');
  assert.equal(isoToSeoulInput('2026-12-06T15:30:00Z'), '2026-12-07T00:30');
  assert.deepEqual([minutes(0), minutes(45), minutes(120), minutes(-75)], ['0분', '45분', '2시간', '-1시간 15분']);
});
