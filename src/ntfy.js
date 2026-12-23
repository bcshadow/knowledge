export const DEFAULT_SERVER = 'https://ntfy.sh';
const DEFAULT_TIMEOUT_MS = 10_000;
const TOPIC_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ERROR_BODY_MAX_CHARS = 200;

export function assertTopic(topic) {
  if (typeof topic !== 'string' || !TOPIC_PATTERN.test(topic)) {
    throw new Error('NTFY_TOPIC 只能包含字母、数字、下划线和连字符，长度 1-64 个字符');
  }
  return topic;
}

export function normalizeServer(server = DEFAULT_SERVER) {
  const value = typeof server === 'string' && server.trim() ? server.trim() : DEFAULT_SERVER;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('NTFY_SERVER 不是有效的 URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('NTFY_SERVER 仅支持 http 或 https');
  }
  if (url.username || url.password) {
    throw new Error('NTFY_SERVER 不应包含用户名或密码，请改用 NTFY_TOKEN');
  }

  url.hash = '';
  url.search = '';
  if (!url.pathname.endsWith('/')) {
    url.pathname += '/';
  }
  return url;
}

function summarizeError(text) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) {
    return '';
  }
  return Array.from(clean).slice(0, ERROR_BODY_MAX_CHARS).join('');
}

export async function publishNtfy({
  topic,
  title,
  message,
  server = DEFAULT_SERVER,
  token,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  assertTopic(topic);
  if (typeof title !== 'string' || title.trim() === '') {
    throw new Error('ntfy 标题不能为空');
  }
  if (typeof message !== 'string' || message.trim() === '') {
    throw new Error('ntfy 消息正文不能为空');
  }

  const url = normalizeServer(server);
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Markdown: 'yes',
  };
  const trimmedToken = typeof token === 'string' ? token.trim() : '';
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`;
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ topic, title, message }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError') {
      throw new Error('ntfy 请求超时', { cause });
    }
    const code = cause?.code ?? cause?.cause?.code;
    throw new Error(`ntfy 网络请求失败${code ? `（${code}）` : ''}`, { cause });
  }

  if (!response.ok) {
    let detail = '';
    try {
      detail = await response.text();
    } catch {
      detail = '';
    }
    const summary = summarizeError(detail);
    throw new Error(`ntfy 发布失败（HTTP ${response.status}）${summary ? `：${summary}` : ''}`);
  }
}
