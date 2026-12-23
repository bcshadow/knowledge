export const DEFAULT_BASE_URL = 'https://apis.tianapi.com';
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_000];

const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`字段 ${field} 缺失或为空`);
  }
  return value.trim();
}

function optionalText(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeArticleUrl(value) {
  const raw = optionalText(value);
  if (!raw) {
    return null;
  }
  const candidate = raw.startsWith('//') ? `https:${raw}` : raw;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function parseTenwhy(result) {
  const list = result?.list;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('字段 result.list 缺失或为空');
  }
  return {
    entries: list.map((entry, index) => ({
      title: requireText(entry?.title, `result.list[${index}].title`),
      content: requireText(entry?.content, `result.list[${index}].content`),
    })),
  };
}

function parseContent(result) {
  return {
    entries: [{ content: requireText(result?.content, 'result.content') }],
  };
}

function parseDialogue(result) {
  const lines = [requireText(result?.dialogue, 'result.dialogue')];
  const english = optionalText(result?.english);
  if (english) {
    lines.push(english);
  }
  return {
    entries: [{ title: optionalText(result?.source), content: lines.join('\n') }],
  };
}

function parseEnmaxim(result) {
  return {
    entries: [
      {
        title: requireText(result?.en, 'result.en'),
        content: requireText(result?.zh, 'result.zh'),
      },
    ],
  };
}

function parseEsports(result) {
  const list = result?.list;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('字段 result.list 缺失或为空');
  }
  return {
    entries: list.map((entry, index) => {
      const title = requireText(entry?.title, `result.list[${index}].title`);
      const description = optionalText(entry?.description);
      const source = optionalText(entry?.source);
      const ctime = optionalText(entry?.ctime);
      const url = normalizeArticleUrl(entry?.url);
      const meta = [source, ctime].filter(Boolean).join(' · ');
      const parts = [description, meta ? `来源：${meta}` : null].filter(Boolean);
      return {
        title,
        content: parts.join('\n') || '暂无描述',
        ...(url ? { url } : {}),
      };
    }),
  };
}

export const ITEMS = [
  {
    id: 'tenwhy',
    heading: '十万个为什么',
    path: '/tenwhy/index',
    parse: parseTenwhy,
  },
  {
    id: 'healthtip',
    heading: '健康小提示',
    path: '/healthtip/index',
    parse: parseContent,
  },
  {
    id: 'qiaomen',
    heading: '生活小窍门',
    path: '/qiaomen/index',
    parse: parseContent,
  },
  {
    id: 'dialogue',
    heading: '经典台词',
    path: '/dialogue/index',
    parse: parseDialogue,
  },
  {
    id: 'enmaxim',
    heading: '英语格言',
    path: '/enmaxim/index',
    parse: parseEnmaxim,
  },
  {
    id: 'esports',
    heading: '电竞资讯',
    path: '/esports/index',
    params: { num: 10, form: 1, page: 1 },
    parse: parseEsports,
  },
];

export class TianapiError extends Error {
  constructor(api, message, { code, status, retryable = false, cause } = {}) {
    super(`${api}：${message}`, { cause });
    this.name = 'TianapiError';
    this.api = api;
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

async function requestOnce(item, url, { fetchImpl, timeoutMs }) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError') {
      throw new TianapiError(item.id, '请求超时', { retryable: true, cause });
    }
    const code = cause?.code ?? cause?.cause?.code;
    throw new TianapiError(item.id, `网络请求失败${code ? `（${code}）` : ''}`, {
      retryable: true,
      cause,
    });
  }

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    throw new TianapiError(item.id, `HTTP ${response.status}`, {
      status: response.status,
      retryable,
    });
  }

  let data;
  try {
    data = await response.json();
  } catch (cause) {
    throw new TianapiError(item.id, '返回内容不是有效的 JSON', { cause });
  }

  if (data?.code !== 200) {
    const code = data?.code;
    const detail = typeof data?.msg === 'string' && data.msg.trim() ? data.msg.trim() : '未知错误';
    throw new TianapiError(item.id, `业务错误 [${code ?? '未知'}]：${detail}`, {
      code,
      retryable: code === 130,
    });
  }

  try {
    return item.parse(data.result);
  } catch (cause) {
    throw new TianapiError(item.id, `返回数据格式异常：${cause.message}`, { cause });
  }
}

export async function fetchItem(
  item,
  {
    apiKey,
    params = item.params ?? {},
    fetchImpl = fetch,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    sleep = sleepDefault,
  } = {},
) {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!trimmedKey) {
    throw new Error('缺少天行数据 API Key');
  }

  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const url = new URL(item.path, base);
  url.searchParams.set('key', trimmedKey);

  for (const [name, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      url.searchParams.set(name, String(value));
    }
  }

  let lastError;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    if (attempt > 0) {
      await sleep(retryDelaysMs[attempt - 1]);
    }
    try {
      return await requestOnce(item, url, { fetchImpl, timeoutMs });
    } catch (error) {
      lastError = error;
      const canRetry =
        error instanceof TianapiError && error.retryable && attempt < retryDelaysMs.length;
      if (!canRetry) {
        throw error;
      }
    }
  }

  throw lastError;
}
