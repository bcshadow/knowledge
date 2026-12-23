import test from 'node:test';
import assert from 'node:assert/strict';
import { REQUEST_INTERVAL_MS, readConfig, run } from '../src/index.js';

const baseEnv = {
  TIANAPI_KEY: 'test-api-key',
  NTFY_TOPIC: 'daily-knowledge-test',
  NTFY_SERVER: 'https://ntfy.sh',
};
const morningNow = new Date('2026-12-21T16:30:00Z');
const eveningNow = new Date('2026-12-22T14:00:00Z');
const defaultTenwhyItem = { title: '天空为什么是蓝色的？', content: '瑞利散射。' };

function makeFetch({
  failures = new Set(),
  tenwhyItems = [defaultTenwhyItem],
  ntfyStatus = 200,
} = {}) {
  const calls = { api: [], ntfy: [] };
  const fetchImpl = async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === 'apis.tianapi.com') {
      calls.api.push({
        path: parsed.pathname,
        method: init.method,
        params: Object.fromEntries(parsed.searchParams.entries()),
      });
      if (failures.has(parsed.pathname)) {
        return new Response(JSON.stringify({ code: 150, msg: 'API可用次数不足' }), {
          status: 200,
        });
      }

      const responses = {
        '/tenwhy/index': {
          code: 200,
          msg: 'success',
          result: { list: tenwhyItems },
        },
        '/healthtip/index': { code: 200, msg: 'success', result: { content: '多喝水。' } },
        '/qiaomen/index': { code: 200, msg: 'success', result: { content: '煮蛋加盐。' } },
        '/dialogue/index': {
          code: 200,
          msg: 'success',
          result: {
            source: '夏日的么么茶',
            dialogue: '你不要对我这么好。',
            english: 'Don’t be so nice to me.',
          },
        },
        '/enmaxim/index': {
          code: 200,
          msg: 'success',
          result: { en: 'Better be blamed by our kith and kin.', zh: '宁可让亲人责备。' },
        },
        '/esports/index': {
          code: 200,
          msg: 'success',
          result: {
            list: [
              {
                title: '《Apex英雄》封禁多个开挂者',
                url: '//dj.sina.com.cn/article/nkezefv8241727.shtml',
                description: '反作弊措施已奏效。',
                source: '新浪电竞',
                ctime: '2021-03-18 16:35',
              },
            ],
            allnum: 500,
            curpage: 1,
          },
        },
      };
      return new Response(JSON.stringify(responses[parsed.pathname]), { status: 200 });
    }

    calls.ntfy.push({
      url: parsed.href,
      method: init.method,
      headers: init.headers,
      body: JSON.parse(init.body),
    });
    return new Response(JSON.stringify({ id: 'msg-1', error: 'server error' }), {
      status: ntfyStatus,
    });
  };
  return { fetchImpl, calls };
}

const noSleep = async () => {};

function makeLogger() {
  const messages = [];
  return {
    messages,
    info: (...args) => messages.push(args.join(' ')),
    error: (...args) => messages.push(args.join(' ')),
  };
}

test('六项成功只发送一条通知并返回 0，电竞资讯使用固定参数', async () => {
  const { fetchImpl, calls } = makeFetch();
  const logger = makeLogger();

  const exitCode = await run({ slot: 'morning', env: baseEnv, now: morningNow, fetchImpl, logger, sleep: noSleep });

  assert.equal(exitCode, 0);
  assert.deepEqual(
    calls.api.map((call) => call.path),
    [
      '/tenwhy/index',
      '/healthtip/index',
      '/qiaomen/index',
      '/dialogue/index',
      '/enmaxim/index',
      '/esports/index',
    ],
  );
  for (const call of calls.api) {
    assert.equal(call.method, 'GET');
  }
  assert.deepEqual(calls.api[0].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[1].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[2].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[3].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[4].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[5].params, {
    key: 'test-api-key',
    num: '10',
    form: '1',
    page: '1',
  });
  assert.equal(calls.ntfy.length, 1);
  assert.equal(calls.ntfy[0].method, 'POST');
  assert.equal(calls.ntfy[0].url, 'https://ntfy.sh/');
  assert.equal(calls.ntfy[0].headers.Markdown, 'yes');
  assert.deepEqual(calls.ntfy[0].body, {
    topic: 'daily-knowledge-test',
    title: '每日早报 · 12月22日',
    message: [
      '【十万个为什么】',
      '天空为什么是蓝色的？',
      '瑞利散射。',
      '',
      '【健康小提示】',
      '多喝水。',
      '',
      '【生活小窍门】',
      '煮蛋加盐。',
      '',
      '【经典台词】',
      '夏日的么么茶',
      '你不要对我这么好。',
      'Don’t be so nice to me.',
      '',
      '【英语格言】',
      'Better be blamed by our kith and kin.',
      '宁可让亲人责备。',
      '',
      '【电竞资讯】',
      '[《Apex英雄》封禁多个开挂者](https://dj.sina.com.cn/article/nkezefv8241727.shtml)',
      '反作弊措施已奏效。',
      '来源：新浪电竞 · 2021-03-18 16:35',
    ].join('\n'),
  });
  assert.equal(logger.messages.some((message) => message.includes('已推送：每日早报')), true);
});

test('六个接口按固定间隔串行请求，第一项前不等待', async () => {
  const { fetchImpl } = makeFetch();
  const events = [];
  const timedFetch = async (url, init) => {
    const parsed = new URL(String(url));
    if (parsed.hostname === 'apis.tianapi.com') {
      events.push(`请求：${parsed.pathname}`);
    }
    return fetchImpl(url, init);
  };

  const exitCode = await run({
    slot: 'morning',
    env: baseEnv,
    now: morningNow,
    fetchImpl: timedFetch,
    logger: makeLogger(),
    sleep: async (ms) => {
      events.push(`等待：${ms}`);
    },
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(events, [
    '请求：/tenwhy/index',
    `等待：${REQUEST_INTERVAL_MS}`,
    '请求：/healthtip/index',
    `等待：${REQUEST_INTERVAL_MS}`,
    '请求：/qiaomen/index',
    `等待：${REQUEST_INTERVAL_MS}`,
    '请求：/dialogue/index',
    `等待：${REQUEST_INTERVAL_MS}`,
    '请求：/enmaxim/index',
    `等待：${REQUEST_INTERVAL_MS}`,
    '请求：/esports/index',
  ]);
});

test('按配置附加 typeid/num/page，并按编号展示多条十万个为什么', async () => {
  const env = {
    ...baseEnv,
    TENWHY_TYPEID: '2',
    TENWHY_NUM: '2',
    TENWHY_PAGE: '3',
  };
  const tenwhyItems = [
    { title: '天空为什么是蓝色的？', content: '瑞利散射。' },
    { title: '为什么会有四季？', content: '地球公转和地轴倾斜。' },
  ];
  const { fetchImpl, calls } = makeFetch({ tenwhyItems });

  const exitCode = await run({
    slot: 'morning',
    env,
    now: morningNow,
    fetchImpl,
    logger: makeLogger(),
    sleep: noSleep,
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(calls.api[0].params, {
    key: 'test-api-key',
    typeid: '2',
    num: '2',
    page: '3',
  });
  assert.deepEqual(calls.api[1].params, { key: 'test-api-key' });
  assert.deepEqual(calls.api[2].params, { key: 'test-api-key' });
  assert.equal(calls.ntfy.length, 1);
  assert.deepEqual(calls.ntfy[0].body, {
    topic: 'daily-knowledge-test',
    title: '每日早报 · 12月22日',
    message: [
      '【十万个为什么】',
      '1. 天空为什么是蓝色的？',
      '瑞利散射。',
      '',
      '2. 为什么会有四季？',
      '地球公转和地轴倾斜。',
      '',
      '【健康小提示】',
      '多喝水。',
      '',
      '【生活小窍门】',
      '煮蛋加盐。',
      '',
      '【经典台词】',
      '夏日的么么茶',
      '你不要对我这么好。',
      'Don’t be so nice to me.',
      '',
      '【英语格言】',
      'Better be blamed by our kith and kin.',
      '宁可让亲人责备。',
      '',
      '【电竞资讯】',
      '[《Apex英雄》封禁多个开挂者](https://dj.sina.com.cn/article/nkezefv8241727.shtml)',
      '反作弊措施已奏效。',
      '来源：新浪电竞 · 2021-03-18 16:35',
    ].join('\n'),
  });
});

test('TENWHY_TYPEID=0 与空白参数不随请求发送', async () => {
  const env = {
    ...baseEnv,
    TENWHY_TYPEID: '0',
    TENWHY_NUM: '  ',
    TENWHY_PAGE: '',
  };
  const { fetchImpl, calls } = makeFetch();

  const exitCode = await run({
    slot: 'morning',
    env,
    now: morningNow,
    fetchImpl,
    logger: makeLogger(),
    sleep: noSleep,
  });

  assert.equal(exitCode, 0);
  assert.deepEqual(calls.api[0].params, { key: 'test-api-key' });
});

test('单项失败仍推送并返回 1，失败段落显示占位提示', async () => {
  const { fetchImpl, calls } = makeFetch({ failures: new Set(['/tenwhy/index']) });
  const logger = makeLogger();

  const exitCode = await run({
    slot: 'evening',
    env: baseEnv,
    now: eveningNow,
    fetchImpl,
    logger,
    sleep: noSleep,
  });

  assert.equal(exitCode, 1);
  assert.equal(calls.ntfy.length, 1);
  const payload = calls.ntfy[0].body;
  assert.equal(payload.title, '每日晚报 · 12月22日');
  assert.equal(payload.message.includes('【十万个为什么】\n暂时获取失败，请稍后再试。'), true);
  assert.equal(payload.message.includes('【健康小提示】\n多喝水。'), true);
  assert.equal(payload.message.includes('【生活小窍门】\n煮蛋加盐。'), true);
  assert.equal(
    payload.message.includes(
      '【电竞资讯】\n[《Apex英雄》封禁多个开挂者](https://dj.sina.com.cn/article/nkezefv8241727.shtml)',
    ),
    true,
  );
  assert.equal(logger.messages.some((message) => message.includes('获取失败：十万个为什么')), true);
  assert.equal(logger.messages.every((message) => !message.includes('test-api-key')), true);
});

test('所有内容全部失败时不推送并返回 1', async () => {
  const failures = new Set([
    '/tenwhy/index',
    '/healthtip/index',
    '/qiaomen/index',
    '/dialogue/index',
    '/enmaxim/index',
    '/esports/index',
  ]);
  const { fetchImpl, calls } = makeFetch({ failures });
  const logger = makeLogger();

  const exitCode = await run({ slot: 'morning', env: baseEnv, now: morningNow, fetchImpl, logger, sleep: noSleep });

  assert.equal(exitCode, 1);
  assert.equal(calls.api.length, 6);
  assert.equal(calls.ntfy.length, 0);
  assert.equal(
    logger.messages.some((message) => message.includes('所有内容全部获取失败，跳过 ntfy 推送')),
    true,
  );
});

test('ntfy 发布失败时抛出错误', async () => {
  const { fetchImpl } = makeFetch({ ntfyStatus: 500 });
  const logger = makeLogger();

  await assert.rejects(
    run({ slot: 'morning', env: baseEnv, now: morningNow, fetchImpl, logger, sleep: noSleep }),
    /ntfy 发布失败（HTTP 500）/,
  );
});

test('缺少必填配置时给出明确错误，可选配置有默认值', () => {
  assert.throws(() => readConfig({}), /缺少环境变量 TIANAPI_KEY/);
  assert.throws(() => readConfig({ TIANAPI_KEY: 'key' }), /缺少环境变量 NTFY_TOPIC/);
  assert.deepEqual(readConfig({ TIANAPI_KEY: ' key ', NTFY_TOPIC: ' topic ' }), {
    apiKey: 'key',
    topic: 'topic',
    token: undefined,
    server: 'https://ntfy.sh',
    tenwhy: { typeid: undefined, num: undefined, page: undefined },
  });
  assert.deepEqual(
    readConfig({
      TIANAPI_KEY: 'key',
      NTFY_TOPIC: 'topic',
      NTFY_TOKEN: ' tk_x ',
      NTFY_SERVER: ' https://ntfy.example.com ',
      TENWHY_TYPEID: ' 2 ',
      TENWHY_NUM: '3',
      TENWHY_PAGE: '5',
    }),
    {
      apiKey: 'key',
      topic: 'topic',
      token: 'tk_x',
      server: 'https://ntfy.example.com',
      tenwhy: { typeid: 2, num: 3, page: 5 },
    },
  );
});

test('TENWHY_TYPEID=0 视为随机，合法的边界值可以通过', () => {
  assert.deepEqual(
    readConfig({ ...baseEnv, TENWHY_TYPEID: '0' }).tenwhy,
    { typeid: undefined, num: undefined, page: undefined },
  );
  assert.deepEqual(
    readConfig({ ...baseEnv, TENWHY_TYPEID: '11', TENWHY_NUM: '10', TENWHY_PAGE: '1' }).tenwhy,
    { typeid: 11, num: 10, page: 1 },
  );
});

test('TENWHY_* 参数非法时抛出明确错误', () => {
  const cases = [
    ['TENWHY_TYPEID', '12', /TENWHY_TYPEID 必须是 1-11 的整数/],
    ['TENWHY_TYPEID', '-1', /TENWHY_TYPEID 必须是 1-11 的整数/],
    ['TENWHY_TYPEID', '1.5', /TENWHY_TYPEID 必须是 1-11 的整数/],
    ['TENWHY_TYPEID', 'abc', /TENWHY_TYPEID 必须是 1-11 的整数/],
    ['TENWHY_NUM', '0', /TENWHY_NUM 必须是 1-10 的整数/],
    ['TENWHY_NUM', '11', /TENWHY_NUM 必须是 1-10 的整数/],
    ['TENWHY_NUM', '2.5', /TENWHY_NUM 必须是 1-10 的整数/],
    ['TENWHY_PAGE', '0', /TENWHY_PAGE 必须是大于等于 1 的整数/],
    ['TENWHY_PAGE', '-2', /TENWHY_PAGE 必须是大于等于 1 的整数/],
    ['TENWHY_PAGE', '1.2', /TENWHY_PAGE 必须是大于等于 1 的整数/],
  ];

  for (const [name, value, pattern] of cases) {
    assert.throws(() => readConfig({ ...baseEnv, [name]: value }), pattern);
  }
});
