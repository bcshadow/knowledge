import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_MESSAGE_BYTES,
  composeMessage,
  createTitle,
  formatBeijingDate,
  formatEntries,
} from '../src/message.js';

test('标题区分早晚并按北京时间跨日', () => {
  assert.equal(createTitle('morning', new Date('2026-12-21T16:30:00Z')), '每日早报 · 12月22日');
  assert.equal(createTitle('evening', new Date('2026-12-22T14:00:00Z')), '每日晚报 · 12月22日');
  assert.equal(formatBeijingDate(new Date('2026-12-21T15:59:59Z')), '12月21日');
  assert.equal(formatBeijingDate(new Date('2026-12-21T16:00:00Z')), '12月22日');
  assert.throws(() => createTitle('noon'), /不支持的推送时段/);
});

test('十万个为什么单条不加编号，多条按编号并用空行分隔', () => {
  assert.equal(
    formatEntries([{ title: '天空为什么是蓝色的？', content: '瑞利散射。' }]),
    '天空为什么是蓝色的？\n瑞利散射。',
  );
  assert.equal(
    formatEntries([
      { title: '第一问', content: '第一答' },
      { title: '第二问', content: '第二答' },
      { title: '第三问', content: '第三答' },
    ]),
    '1. 第一问\n第一答\n\n2. 第二问\n第二答\n\n3. 第三问\n第三答',
  );
  assert.throws(() => formatEntries([]), /至少需要一条内容/);
  assert.throws(() => formatEntries([{ title: '只有标题', content: '  ' }]), /第 1 条缺少 content/);
});

test('带 url 的条目标题渲染为 Markdown 链接并转义标题符号', () => {
  assert.equal(
    formatEntries([
      {
        title: '《Apex英雄》封禁多个开挂者',
        content: '反作弊措施已奏效。',
        url: 'https://dj.sina.com.cn/article/nkezefv8241727.shtml',
      },
    ]),
    '[《Apex英雄》封禁多个开挂者](https://dj.sina.com.cn/article/nkezefv8241727.shtml)\n反作弊措施已奏效。',
  );
  assert.equal(
    formatEntries([
      { title: '标题 [含方括号]', content: '内容', url: 'https://example.com/a' },
      { title: '第二条', content: '内容二', url: 'https://example.com/b' },
    ]),
    '1. [标题 \\[含方括号\\]](https://example.com/a)\n内容\n\n2. [第二条](https://example.com/b)\n内容二',
  );
});

test('按固定顺序生成三项内容，短内容不裁剪', () => {
  const message = composeMessage([
    {
      heading: '十万个为什么',
      title: '天空为什么是蓝色的？',
      body: '瑞利散射让蓝光更容易被散射。',
    },
    { heading: '健康小提示', body: '久坐后起来活动一下。' },
    { heading: '生活小窍门', body: '煮蛋时在水里加一点盐。' },
  ]);

  const expected = [
    '【十万个为什么】',
    '天空为什么是蓝色的？',
    '瑞利散射让蓝光更容易被散射。',
    '',
    '【健康小提示】',
    '久坐后起来活动一下。',
    '',
    '【生活小窍门】',
    '煮蛋时在水里加一点盐。',
  ].join('\n');

  assert.equal(message, expected);
  assert.ok(Buffer.byteLength(message, 'utf8') <= MAX_MESSAGE_BYTES);
  assert.equal(message.includes('…'), false);
});

test('超长内容裁剪到字节上限，保留全部小节与另外两项', () => {
  const longAnswer = `开头${'很长的解答。'.repeat(400)}${'😀'.repeat(200)}结尾`;
  const message = composeMessage([
    { heading: '十万个为什么', title: '一个很长的问题', body: longAnswer },
    { heading: '健康小提示', body: '多喝水。' },
    { heading: '生活小窍门', body: '煮蛋加盐。' },
  ]);

  const bytes = Buffer.byteLength(message, 'utf8');
  assert.ok(bytes <= MAX_MESSAGE_BYTES, `消息应不超过上限，实际 ${bytes}`);
  assert.ok(bytes > MAX_MESSAGE_BYTES - 10, `应尽量用满长度上限，实际 ${bytes}`);
  assert.ok(message.includes('【十万个为什么】\n一个很长的问题\n开头'));
  assert.ok(message.includes('【健康小提示】\n多喝水。'));
  assert.ok(message.includes('【生活小窍门】\n煮蛋加盐。'));
  assert.ok(message.split('\n\n【健康小提示】')[0].endsWith('…'));
  assert.equal(message.includes('结尾'), false);
  assert.equal(message.includes('\uFFFD'), false);
});

test('多条十万个为什么超长时从末尾截断并保留其他两项', () => {
  const entries = Array.from({ length: 5 }, (_, index) => ({
    title: `第 ${index + 1} 个问题`,
    content: `解答${index + 1}。${'内容'.repeat(160)}`,
  }));
  const message = composeMessage([
    { heading: '十万个为什么', body: formatEntries(entries) },
    { heading: '健康小提示', body: '多喝水。' },
    { heading: '生活小窍门', body: '煮蛋加盐。' },
  ]);

  assert.ok(Buffer.byteLength(message, 'utf8') <= MAX_MESSAGE_BYTES);
  assert.ok(message.includes('【十万个为什么】\n1. 第 1 个问题\n解答1。'));
  assert.ok(message.includes('2. 第 2 个问题\n解答2。'));
  assert.ok(message.includes('3. 第 3 个问题\n解答3。'));
  assert.equal(message.includes('5. 第 5 个问题'), false);
  assert.ok(message.split('\n\n【健康小提示】')[0].endsWith('…'));
  assert.ok(message.includes('【健康小提示】\n多喝水。'));
  assert.ok(message.includes('【生活小窍门】\n煮蛋加盐。'));
  assert.equal(message.includes('\uFFFD'), false);
});

test('裁剪不会拆开多字节字符', () => {
  // 标题行「【A】\n」占 8 字节，上限 16 字节：正文可用 8 字节，省略号占 3 字节，只容得下一个 emoji。
  const message = composeMessage([{ heading: 'A', body: '😀😀😀' }], { maxBytes: 16 });
  assert.equal(message, '【A】\n😀…');
  assert.ok(Buffer.byteLength(message, 'utf8') <= 16);
});

test('多个段落都超长时继续压缩最长段落并保留全部标题', () => {
  const message = composeMessage(
    [
      { heading: '十万个为什么', title: '问题', body: '甲'.repeat(80) },
      { heading: '健康小提示', body: '乙'.repeat(80) },
      { heading: '生活小窍门', body: '丙'.repeat(80) },
    ],
    { maxBytes: 180 },
  );

  assert.ok(Buffer.byteLength(message, 'utf8') <= 180);
  assert.ok(message.includes('【十万个为什么】'));
  assert.ok(message.includes('【健康小提示】'));
  assert.ok(message.includes('【生活小窍门】'));
  assert.ok(message.endsWith('…'));
});

test('固定标题已超过上限时抛出错误', () => {
  assert.throws(
    () => composeMessage([{ heading: '很长的标题', body: '正文' }], { maxBytes: 5 }),
    /无法通过裁剪正文压缩/,
  );
});
