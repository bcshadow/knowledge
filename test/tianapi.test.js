import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, TianapiError, fetchItem } from '../src/tianapi.js';

const getItem = (id) => ITEMS.find((item) => item.id === id);
const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

test('GET 六个接口并解析成功返回', async (t) => {
  const cases = [
    {
      id: 'tenwhy',
      path: '/tenwhy/index',
      expectedParams: {},
      payload: {
        code: 200,
        msg: 'success',
        result: {
          list: [{ title: '天空为什么是蓝色的？', content: '瑞利散射让蓝光更容易被散射。' }],
        },
      },
      expected: {
        entries: [{ title: '天空为什么是蓝色的？', content: '瑞利散射让蓝光更容易被散射。' }],
      },
    },
    {
      id: 'healthtip',
      path: '/healthtip/index',
      expectedParams: {},
      payload: { code: 200, msg: 'success', result: { content: '久坐后起来活动一下。' } },
      expected: { entries: [{ content: '久坐后起来活动一下。' }] },
    },
    {
      id: 'qiaomen',
      path: '/qiaomen/index',
      expectedParams: {},
      payload: { code: 200, msg: 'success', result: { content: '煮蛋时加一点盐。' } },
      expected: { entries: [{ content: '煮蛋时加一点盐。' }] },
    },
    {
      id: 'dialogue',
      path: '/dialogue/index',
      expectedParams: {},
      payload: {
        code: 200,
        msg: 'success',
        result: {
          type: 1,
          source: '夏日的么么茶',
          dialogue: '你不要对我这么好。',
          english: 'Don’t be so nice to me.',
        },
      },
      expected: {
        entries: [
          {
            title: '夏日的么么茶',
            content: '你不要对我这么好。\nDon’t be so nice to me.',
          },
        ],
      },
    },
    {
      id: 'enmaxim',
      path: '/enmaxim/index',
      expectedParams: {},
      payload: {
        code: 200,
        msg: 'success',
        result: {
          en: 'Better be blamed by our kith and kin.',
          zh: '宁可让亲人责备。',
        },
      },
      expected: {
        entries: [
          { title: 'Better be blamed by our kith and kin.', content: '宁可让亲人责备。' },
        ],
      },
    },
    {
      id: 'esports',
      path: '/esports/index',
      expectedParams: { num: '10', form: '1', page: '1' },
      payload: {
        code: 200,
        msg: 'success',
        result: {
          list: [
            {
              title: '《Apex英雄》封禁多个开挂者',
              url: '//dj.sina.com.cn/article/nkezefv8241727.shtml',
              description: '重生娱乐采取反作弊措施。',
              source: '新浪电竞',
              ctime: '2021-03-18 16:35',
            },
          ],
          allnum: 500,
          curpage: 1,
        },
      },
      expected: {
        entries: [
          {
            title: '《Apex英雄》封禁多个开挂者',
            content: '重生娱乐采取反作弊措施。\n来源：新浪电竞 · 2021-03-18 16:35',
            url: 'https://dj.sina.com.cn/article/nkezefv8241727.shtml',
          },
        ],
      },
    },
  ];

  for (const testCase of cases) {
    await t.test(testCase.id, async () => {
      let captured;
      const fetchImpl = async (url, init) => {
        captured = { url: String(url), init };
        return jsonResponse(testCase.payload);
      };

      const data = await fetchItem(getItem(testCase.id), {
        apiKey: 'secret-key',
        fetchImpl,
      });

      assert.deepEqual(data, testCase.expected);
      const url = new URL(captured.url);
      assert.equal(url.origin, 'https://apis.tianapi.com');
      assert.equal(url.pathname, testCase.path);
      assert.equal(url.searchParams.get('key'), 'secret-key');
      assert.deepEqual(Object.fromEntries(url.searchParams.entries()), {
        key: 'secret-key',
        ...testCase.expectedParams,
      });
      assert.equal(captured.init.method, 'GET');
    });
  }
});

test('十万个为什么返回多条时全部解析', async () => {
  const fetchImpl = async () =>
    jsonResponse({
      code: 200,
      msg: 'success',
      result: {
        list: [
          { title: '第一问', content: '第一答' },
          { title: '第二问', content: '第二答' },
        ],
      },
    });

  const data = await fetchItem(getItem('tenwhy'), { apiKey: 'key', fetchImpl });

  assert.deepEqual(data, {
    entries: [
      { title: '第一问', content: '第一答' },
      { title: '第二问', content: '第二答' },
    ],
  });
});

test('电竞资讯 url 支持协议相对地址并忽略缺失或非 http/https 地址', async () => {
  const fetchImpl = async () =>
    jsonResponse({
      code: 200,
      msg: 'success',
      result: {
        list: [
          { title: '协议相对地址', url: ' //example.com/news/1 ' },
          { title: '绝对地址', url: 'http://example.com/news/2' },
          { title: '危险协议', url: 'javascript:alert(1)' },
          { title: '缺少地址' },
        ],
      },
    });

  const data = await fetchItem(getItem('esports'), { apiKey: 'key', fetchImpl });

  assert.deepEqual(
    data.entries.map((entry) => entry.url),
    ['https://example.com/news/1', 'http://example.com/news/2', undefined, undefined],
  );
});

test('只把非空的 params 附加到请求地址', async () => {
  let capturedUrl;
  const fetchImpl = async (url) => {
    capturedUrl = new URL(String(url));
    return jsonResponse({
      code: 200,
      msg: 'success',
      result: { list: [{ title: '问题', content: '解答' }] },
    });
  };

  await fetchItem(getItem('tenwhy'), {
    apiKey: 'key',
    params: { typeid: 2, num: 3, page: 5, word: undefined, empty: '' },
    fetchImpl,
  });

  assert.deepEqual(Object.fromEntries(capturedUrl.searchParams.entries()), {
    key: 'key',
    typeid: '2',
    num: '3',
    page: '5',
  });
  assert.equal(capturedUrl.searchParams.has('word'), false);
  assert.equal(capturedUrl.searchParams.has('empty'), false);
});

test('业务码非 200 不重试，错误中不包含 API Key', async () => {
  let calls = 0;
  let sleeps = 0;
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse({ code: 150, msg: 'API可用次数不足' });
  };

  await assert.rejects(
    fetchItem(getItem('healthtip'), {
      apiKey: 'secret-key',
      fetchImpl,
      sleep: async () => {
        sleeps += 1;
      },
    }),
    (error) => {
      assert.ok(error instanceof TianapiError);
      assert.equal(error.code, 150);
      assert.match(error.message, /healthtip：业务错误 \[150\]：API可用次数不足/);
      assert.equal(error.message.includes('secret-key'), false);
      return true;
    },
  );
  assert.equal(calls, 1);
  assert.equal(sleeps, 0);
});

test('业务码 130 按延迟重试，第三次成功', async () => {
  let calls = 0;
  const delays = [];
  const fetchImpl = async () => {
    calls += 1;
    if (calls <= 2) {
      return jsonResponse({ code: 130, msg: '请求接口频率超过限制' });
    }
    return jsonResponse({ code: 200, msg: 'success', result: { content: '成功内容' } });
  };

  const data = await fetchItem(getItem('healthtip'), {
    apiKey: 'key',
    fetchImpl,
    sleep: async (ms) => {
      delays.push(ms);
    },
  });

  assert.deepEqual(data, { entries: [{ content: '成功内容' }] });
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
});

test('业务码 130 重试耗尽后抛出最后一次错误', async () => {
  let calls = 0;
  const delays = [];
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse({ code: 130, msg: '请求接口频率超过限制' });
  };

  await assert.rejects(
    fetchItem(getItem('healthtip'), {
      apiKey: 'key',
      fetchImpl,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }),
    (error) => {
      assert.ok(error instanceof TianapiError);
      assert.equal(error.code, 130);
      assert.match(error.message, /healthtip：业务错误 \[130\]：请求接口频率超过限制/);
      return true;
    },
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
});

test('缺少列表或正文时视为格式异常且不重试', async (t) => {
  const cases = [
    { name: 'tenwhy 空列表', id: 'tenwhy', result: { list: [] } },
    {
      name: 'tenwhy 正文为空',
      id: 'tenwhy',
      result: { list: [{ title: '只有标题', content: '   ' }] },
    },
    {
      name: 'tenwhy 后续条目缺少正文',
      id: 'tenwhy',
      result: {
        list: [
          { title: '第一问', content: '第一答' },
          { title: '第二问', content: '' },
        ],
      },
    },
    { name: 'healthtip 正文为空', id: 'healthtip', result: { content: '   ' } },
    { name: 'qiaomen 缺少正文', id: 'qiaomen', result: {} },
    { name: 'dialogue 缺少台词', id: 'dialogue', result: { source: '', english: '' } },
    { name: 'enmaxim 缺少英文', id: 'enmaxim', result: { zh: '只有中文' } },
    { name: 'esports 空列表', id: 'esports', result: { list: [] } },
    {
      name: 'esports 后续条目缺少标题',
      id: 'esports',
      result: {
        list: [
          { title: '第一条', description: '内容' },
          { title: '', description: '内容' },
        ],
      },
    },
  ];

  for (const testCase of cases) {
    await t.test(testCase.name, async () => {
      let calls = 0;
      const fetchImpl = async () => {
        calls += 1;
        return jsonResponse({ code: 200, msg: 'success', result: testCase.result });
      };

      await assert.rejects(
        fetchItem(getItem(testCase.id), {
          apiKey: 'key',
          fetchImpl,
          sleep: async () => assert.fail('格式错误不应触发重试'),
        }),
        /返回数据格式异常/,
      );
      assert.equal(calls, 1);
    });
  }
});

test('非 JSON 响应不重试', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response('<html>gateway error</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    });
  };

  await assert.rejects(
    fetchItem(getItem('qiaomen'), {
      apiKey: 'key',
      fetchImpl,
      sleep: async () => assert.fail('非 JSON 响应不应触发重试'),
    }),
    /qiaomen：返回内容不是有效的 JSON/,
  );
  assert.equal(calls, 1);
});

test('网络错误与 HTTP 429/5xx 按延迟重试，第三次成功', async (t) => {
  const scenarios = [
    {
      name: '网络错误',
      fail: () => {
        throw new TypeError('fetch failed');
      },
    },
    {
      name: 'HTTP 503',
      fail: () => jsonResponse({ code: 503 }, 503),
    },
    {
      name: 'HTTP 429',
      fail: () => jsonResponse({ code: 429 }, 429),
    },
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async () => {
      let calls = 0;
      const delays = [];
      const fetchImpl = async () => {
        calls += 1;
        if (calls <= 2) {
          return scenario.fail();
        }
        return jsonResponse({ code: 200, msg: 'success', result: { content: '成功内容' } });
      };

      const data = await fetchItem(getItem('healthtip'), {
        apiKey: 'key',
        fetchImpl,
        sleep: async (ms) => {
          delays.push(ms);
        },
      });

      assert.deepEqual(data, { entries: [{ content: '成功内容' }] });
      assert.equal(calls, 3);
      assert.deepEqual(delays, [1000, 2000]);
    });
  }
});

test('HTTP 400 不重试', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse({ code: 400, msg: 'bad request' }, 400);
  };

  await assert.rejects(
    fetchItem(getItem('healthtip'), {
      apiKey: 'key',
      fetchImpl,
      sleep: async () => assert.fail('HTTP 400 不应触发重试'),
    }),
    /healthtip：HTTP 400/,
  );
  assert.equal(calls, 1);
});

test('重试耗尽后抛出最后一次错误', async () => {
  let calls = 0;
  const delays = [];
  const fetchImpl = async () => {
    calls += 1;
    return jsonResponse({ code: 503 }, 503);
  };

  await assert.rejects(
    fetchItem(getItem('tenwhy'), {
      apiKey: 'key',
      fetchImpl,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }),
    /tenwhy：HTTP 503/,
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
});

test('超时归类为可重试并最终抛出请求超时', async () => {
  let calls = 0;
  const delays = [];
  const timeoutError = Object.assign(new Error('The operation was aborted'), {
    name: 'TimeoutError',
  });
  const fetchImpl = async () => {
    calls += 1;
    throw timeoutError;
  };

  await assert.rejects(
    fetchItem(getItem('tenwhy'), {
      apiKey: 'key',
      fetchImpl,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }),
    /tenwhy：请求超时/,
  );
  assert.equal(calls, 3);
  assert.deepEqual(delays, [1000, 2000]);
});

test('网络异常信息不回显请求地址或 API Key', async () => {
  const apiKey = 'super-secret-key';
  const cause = Object.assign(
    new TypeError(`request to https://apis.tianapi.com/tenwhy/index?key=${apiKey} failed`),
    { code: 'ECONNRESET' },
  );
  const fetchImpl = async () => {
    throw cause;
  };

  await assert.rejects(
    fetchItem(getItem('tenwhy'), {
      apiKey,
      params: { typeid: 2, num: 3 },
      fetchImpl,
      retryDelaysMs: [],
    }),
    (error) => {
      assert.match(error.message, /tenwhy：网络请求失败（ECONNRESET）/);
      assert.equal(error.message.includes(apiKey), false);
      return true;
    },
  );
});

test('缺少 API Key 时直接报错且不发起请求', async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
  };

  await assert.rejects(
    fetchItem(getItem('qiaomen'), { apiKey: '   ', fetchImpl }),
    /缺少天行数据 API Key/,
  );
  assert.equal(called, false);
});
