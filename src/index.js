import { pathToFileURL } from 'node:url';
import { ITEMS, fetchItem } from './tianapi.js';
import {
  FAILURE_PLACEHOLDER,
  MAX_MESSAGE_BYTES,
  assertSlot,
  composeMessage,
  createTitle,
  formatEntries,
} from './message.js';
import { DEFAULT_SERVER, publishNtfy } from './ntfy.js';

export const REQUEST_INTERVAL_MS = 500;

const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseIntegerSetting(
  rawValue,
  name,
  { min, max = Number.MAX_SAFE_INTEGER, zeroAsUnset = false, hint },
) {
  const text = rawValue == null ? '' : String(rawValue).trim();
  if (text === '') {
    return undefined;
  }

  const value = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  if (zeroAsUnset && value === 0) {
    return undefined;
  }
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} ${hint}`);
  }
  return value;
}

export function readConfig(env = process.env) {
  const apiKey = env.TIANAPI_KEY?.trim();
  if (!apiKey) {
    throw new Error('缺少环境变量 TIANAPI_KEY');
  }
  const topic = env.NTFY_TOPIC?.trim();
  if (!topic) {
    throw new Error('缺少环境变量 NTFY_TOPIC');
  }
  return {
    apiKey,
    topic,
    token: env.NTFY_TOKEN?.trim() || undefined,
    server: env.NTFY_SERVER?.trim() || DEFAULT_SERVER,
    tenwhy: {
      typeid: parseIntegerSetting(env.TENWHY_TYPEID, 'TENWHY_TYPEID', {
        min: 1,
        max: 11,
        zeroAsUnset: true,
        hint: '必须是 1-11 的整数（留空或 0 表示随机）',
      }),
      num: parseIntegerSetting(env.TENWHY_NUM, 'TENWHY_NUM', {
        min: 1,
        max: 10,
        hint: '必须是 1-10 的整数（留空使用接口默认值 1）',
      }),
      page: parseIntegerSetting(env.TENWHY_PAGE, 'TENWHY_PAGE', {
        min: 1,
        hint: '必须是大于等于 1 的整数（留空使用接口默认值 1）',
      }),
    },
  };
}

export async function run({
  slot,
  env = process.env,
  now = new Date(),
  fetchImpl = fetch,
  logger = console,
  maxBytes = MAX_MESSAGE_BYTES,
  timeoutMs,
  retryDelaysMs,
  sleep = sleepDefault,
  requestIntervalMs = REQUEST_INTERVAL_MS,
} = {}) {
  assertSlot(slot);
  const config = readConfig(env);
  const title = createTitle(slot, now);

  const sections = [];
  const failedHeadings = [];

  for (const [index, item] of ITEMS.entries()) {
    if (index > 0) {
      await sleep(requestIntervalMs);
    }
    try {
      const data = await fetchItem(item, {
        apiKey: config.apiKey,
        params: item.id === 'tenwhy' ? config.tenwhy : undefined,
        fetchImpl,
        timeoutMs,
        retryDelaysMs,
        sleep,
      });

      sections.push({
        heading: item.heading,
        body: formatEntries(data.entries),
      });
      logger.info(`已获取：${item.heading}`);
    } catch (error) {
      failedHeadings.push(item.heading);
      sections.push({
        heading: item.heading,
        body: FAILURE_PLACEHOLDER,
      });
      logger.error(`获取失败：${item.heading}（${error.message}）`);
    }
  }

  if (failedHeadings.length === ITEMS.length) {
    logger.error('所有内容全部获取失败，跳过 ntfy 推送');
    return 1;
  }

  const message = composeMessage(sections, { maxBytes });
  await publishNtfy({
    topic: config.topic,
    title,
    message,
    server: config.server,
    token: config.token,
    fetchImpl,
    timeoutMs,
  });
  logger.info(`已推送：${title}`);

  if (failedHeadings.length > 0) {
    logger.error(`推送已发送，但以下内容获取失败：${failedHeadings.join('、')}`);
    return 1;
  }

  return 0;
}

async function main() {
  const slot = process.argv[2];
  const exitCode = await run({ slot });
  process.exitCode = exitCode;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((error) => {
    console.error(`推送失败：${error.message}`);
    process.exitCode = 1;
  });
}
