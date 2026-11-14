import {
  allowMessage,
  allowToolRound,
  parseDailyLimit,
  parseToolRoundRatio,
  type UsageRow,
} from './metering.ts';
import { assertEquals, test } from './testRuntime.ts';

test('parseToolRoundRatio falls back to 3 for missing or garbage values', () => {
  for (const raw of [undefined, '', 'abc', '0', '-2', 'NaN', 'Infinity']) {
    assertEquals(parseToolRoundRatio(raw), 3);
  }
  assertEquals(parseToolRoundRatio('2'), 2);
  assertEquals(parseToolRoundRatio('4.7'), 4);
});

test('parseDailyLimit falls back to 300 for missing or garbage values', () => {
  for (const raw of [undefined, '', 'x', '0', '-1']) assertEquals(parseDailyLimit(raw), 300);
  assertEquals(parseDailyLimit('50'), 50);
});

test('allowMessage counts only while under the limit and reports the would-be count', () => {
  assertEquals(allowMessage(null, 300), { allowed: true, row: { messageCount: 1, toolRoundCount: 0 }, count: 1 });
  assertEquals(allowMessage({ messageCount: 299, toolRoundCount: 5 }, 300).count, 300);
  const rejected = allowMessage({ messageCount: 300, toolRoundCount: 5 }, 300);
  assertEquals(rejected, { allowed: false, row: { messageCount: 300, toolRoundCount: 5 }, count: 301 });
});

test('allowToolRound uses ratio x min(messages, limit), and ratio x 1 with no row', () => {
  assertEquals(allowToolRound(null, 3, 300).allowed, true);
  let row: UsageRow | null = null;
  let allowed = 0;
  for (let i = 0; i < 10; i += 1) {
    const result = allowToolRound(row, 3, 300);
    row = result.row;
    if (result.allowed) allowed += 1;
  }
  assertEquals(allowed, 3);
  assertEquals(allowToolRound({ messageCount: 2, toolRoundCount: 5 }, 3, 300).allowed, true);
  assertEquals(allowToolRound({ messageCount: 2, toolRoundCount: 6 }, 3, 300).allowed, false);
  assertEquals(allowToolRound({ messageCount: 10_000, toolRoundCount: 900 }, 3, 300).allowed, false);
});

test('worst case: rejected-message spam cannot lift messages above the limit or rounds above ratio x limit', () => {
  const limit = 300;
  const ratio = 3;
  let row: UsageRow | null = null;
  for (let i = 0; i < 5_000; i += 1) row = allowMessage(row, limit).row;
  for (let i = 0; i < 50_000; i += 1) row = allowToolRound(row, ratio, limit).row;
  for (let i = 0; i < 5_000; i += 1) row = allowMessage(row, limit).row;
  assertEquals(row, { messageCount: limit, toolRoundCount: ratio * limit });
});
