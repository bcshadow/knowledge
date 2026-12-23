import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeServer, publishNtfy } from '../src/ntfy.js';

test('通过 JSON 发布到默认服务器，未配置令牌时不带鉴权头', async () => {
  let captured;
  const fetchImpl = async (url, init) => {
    captured = { url: String(url), init };
    return new Response(JSON.stringify({ id: 'msg-1' }), { status: 200 });
  };

  await publishNtfy({
    topic: 'daily-topic_1',
    title: '每日早报 · 12月22日',
    message: '【健康小提示】\n多喝水。',
    fetchImpl,
  });

  assert.equal(captured.url, 'https://ntfy.sh/');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['Content-Type'], 'application/json');
  assert.equal(captured.init.headers.Markdown, 'yes');
  assert.equal(captured.init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(captured.init.body), {
    topic: 'daily-topic_1',
    title: '每日早报 · 12月22日',
    message: '【健康小提示】\n多喝水。',
  });
});

test('配置令牌时使用 Bearer 鉴权并支持自定义服务器', async () => {
  let captured;
  const fetchImpl = async (url, init) => {
    captured = { url: String(url), init };
    return new Response('{}', { status: 200 });
  };

  await publishNtfy({
    topic: 'daily-topic',
    title: '每日晚报 · 12月22日',
    message: '正文',
    server: 'https://ntfy.example.com/base',
    token: '  tk_secret_token  ',
    fetchImpl,
  });

  assert.equal(captured.url, 'https://ntfy.example.com/base/');
  assert.equal(captured.init.headers.Authorization, 'Bearer tk_secret_token');
  assert.deepEqual(JSON.parse(captured.init.body), {
    topic: 'daily-topic',
    title: '每日晚报 · 12月22日',
    message: '正文',
  });
});

test('拒绝非法 topic 且不发起请求', async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
  };

  for (const topic of ['', 'has space', 'has/slash', '中文topic', 'a'.repeat(65)]) {
    await assert.rejects(
      publishNtfy({ topic, title: '标题', message: '正文', fetchImpl }),
      /NTFY_TOPIC 只能包含/,
    );
  }
  assert.equal(called, false);
});

test('校验服务器地址并规范化路径', () => {
  assert.equal(normalizeServer('').href, 'https://ntfy.sh/');
  assert.equal(normalizeServer('https://ntfy.example.com/base?x=1#part').href, 'https://ntfy.example.com/base/');
  assert.throws(() => normalizeServer('not-a-url'), /NTFY_SERVER 不是有效的 URL/);
  assert.throws(() => normalizeServer('ftp://example.com'), /仅支持 http 或 https/);
  assert.throws(() => normalizeServer('https://user:pass@example.com'), /不应包含用户名或密码/);
});

test('非 2xx 抛出包含状态与服务端摘要的错误，且不泄露 token', async () => {
  const token = 'tk_super_secret_token';
  const fetchImpl = async () => new Response('forbidden for topic\n', { status: 403 });

  await assert.rejects(
    publishNtfy({
      topic: 'daily-topic',
      title: '标题',
      message: '正文',
      token,
      fetchImpl,
    }),
    (error) => {
      assert.match(error.message, /ntfy 发布失败（HTTP 403）：forbidden for topic/);
      assert.equal(error.message.includes(token), false);
      return true;
    },
  );
});

test('网络异常转为清晰错误且不泄露 token', async () => {
  const token = 'tk_super_secret_token';
  const fetchImpl = async () => {
    throw Object.assign(new TypeError(`request failed with token ${token}`), {
      code: 'ECONNRESET',
    });
  };

  await assert.rejects(
    publishNtfy({
      topic: 'daily-topic',
      title: '标题',
      message: '正文',
      token,
      fetchImpl,
    }),
    (error) => {
      assert.match(error.message, /ntfy 网络请求失败（ECONNRESET）/);
      assert.equal(error.message.includes(token), false);
      return true;
    },
  );
});
