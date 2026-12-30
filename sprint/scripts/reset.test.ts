import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resetTime } from '../server/agents/gemini';

const now = Date.parse('2027-01-01T10:00:00Z');
const soon = { at: now + 30 * 60_000, known: false };
const bucket = (window: string, remaining_fraction: number, reset_time?: string) => ({ window, remaining_fraction, reset_time });
const usage = (buckets: object[], others: object[] = []) => async () =>
  JSON.stringify({ command: { data: { groups: [{ name: 'Gemini Models', buckets }, { name: 'Claude and GPT models', buckets: others }] } } });
const at = (iso: string) => ({ at: Date.parse(iso), known: true });

test('the window that is spent gives the time, the later one when both are', async () => {
  const five = bucket('5h', 0, '2027-01-01T12:00:00Z'), week = bucket('weekly', 0, '2027-01-04T10:00:00Z');
  assert.deepEqual(await resetTime(now, usage([bucket('weekly', 0.4, '2027-01-04T10:00:00Z'), five])), at('2027-01-01T12:00:00Z'));
  assert.deepEqual(await resetTime(now, usage([week, bucket('5h', 1, '2027-01-01T12:00:00Z')])), at('2027-01-04T10:00:00Z'));
  assert.deepEqual(await resetTime(now, usage([week, five])), at('2027-01-04T10:00:00Z'));
});

test('one percent left counts as spent', async () => {
  assert.deepEqual(await resetTime(now, usage([bucket('5h', 0.009, '2027-01-01T12:00:00Z')])), at('2027-01-01T12:00:00Z'));
});

test('a time that is not certain is said to be unknown', async () => {
  const cases = [
    usage([bucket('5h', 0.5, '2027-01-01T12:00:00Z')]),
    usage([bucket('5h', 0)]),
    usage([bucket('5h', 0, '2027-01-01T09:00:00Z')]),
    usage([], [bucket('5h', 0, '2027-01-01T12:00:00Z')]),
    async () => 'not json',
    async (): Promise<string> => { throw new Error('agy'); },
  ];
  for (const read of cases) assert.deepEqual(await resetTime(now, read), soon);
});

test('the text of an older version is still read', async () => {
  assert.deepEqual(await resetTime(now, async () => 'Gemini Models\tFive Hour Limit Remaining\t0%\t2027-01-01T12:00:00Z'), at('2027-01-01T12:00:00Z'));
});
