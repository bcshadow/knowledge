export const MAX_MESSAGE_BYTES = 3800;
export const FAILURE_PLACEHOLDER = '暂时获取失败，请稍后再试。';

const ELLIPSIS = '…';
const SLOT_NAMES = {
  morning: '每日早报',
  evening: '每日晚报',
};
const beijingDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
});

const byteLength = (text) => Buffer.byteLength(text, 'utf8');

export function assertSlot(slot) {
  if (slot !== 'morning' && slot !== 'evening') {
    throw new Error(`不支持的推送时段：${slot ?? '（空）'}，应为 morning 或 evening`);
  }
  return slot;
}

export function formatBeijingDate(now = new Date()) {
  const parts = beijingDateFormatter.formatToParts(now);
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return `${month}月${day}日`;
}

export function createTitle(slot, now = new Date()) {
  assertSlot(slot);
  return `${SLOT_NAMES[slot]} · ${formatBeijingDate(now)}`;
}

function requireEntryText(value, field, index) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`第 ${index + 1} 条缺少 ${field}`);
  }
  return value.trim();
}

function escapeLinkText(text) {
  return text.replace(/([\\[\]])/g, '\\$1');
}

export function formatEntries(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new TypeError('formatEntries 至少需要一条内容');
  }

  const numbered = entries.length > 1;
  return entries
    .map((entry, index) => {
      const content = requireEntryText(entry?.content, 'content', index);
      const title = entry?.title == null ? null : requireEntryText(entry.title, 'title', index);
      const url = typeof entry?.url === 'string' && entry.url.trim() ? entry.url.trim() : null;
      const displayTitle =
        title !== null && url !== null ? `[${escapeLinkText(title)}](${url})` : title;
      const lines = [];
      if (displayTitle !== null) {
        lines.push(numbered ? `${index + 1}. ${displayTitle}` : displayTitle);
      } else if (numbered) {
        lines.push(`${index + 1}.`);
      }
      lines.push(content);
      return lines.join('\n');
    })
    .join('\n\n');
}

function requireText(value, field, index) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`第 ${index + 1} 段缺少 ${field}`);
  }
  return value.trim();
}

function renderSection({ heading, title, body }) {
  const lines = [`【${heading}】`];
  if (title) {
    lines.push(title);
  }
  lines.push(body);
  return lines.join('\n');
}

function renderMessage(sections) {
  return sections.map(renderSection).join('\n\n');
}

function truncateBody(text, maxBytes) {
  if (maxBytes <= 0) {
    return '';
  }
  const ellipsisBytes = byteLength(ELLIPSIS);
  if (maxBytes < ellipsisBytes) {
    return '';
  }

  const budget = maxBytes - ellipsisBytes;
  let used = 0;
  let prefix = '';
  for (const char of text) {
    const size = byteLength(char);
    if (used + size > budget) {
      break;
    }
    prefix += char;
    used += size;
  }
  return `${prefix.trimEnd()}${ELLIPSIS}`;
}

export function composeMessage(sections, { maxBytes = MAX_MESSAGE_BYTES } = {}) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new TypeError('composeMessage 至少需要一个内容段落');
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new TypeError('maxBytes 必须是正整数');
  }

  const state = sections.map((section, index) => ({
    heading: requireText(section?.heading, 'heading', index),
    title: section?.title == null ? null : requireText(section.title, 'title', index),
    body: requireText(section?.body, 'body', index),
  }));

  let message = renderMessage(state);
  while (byteLength(message) > maxBytes) {
    let targetIndex = -1;
    let targetBytes = 0;
    for (let index = 0; index < state.length; index += 1) {
      const bodyBytes = byteLength(state[index].body);
      if (bodyBytes > targetBytes) {
        targetBytes = bodyBytes;
        targetIndex = index;
      }
    }

    if (targetIndex === -1) {
      throw new Error(`消息固定部分已超过 ${maxBytes} 字节，无法通过裁剪正文压缩`);
    }

    const emptyLayout = state.map((section, index) =>
      index === targetIndex ? { ...section, body: '' } : section,
    );
    const fixedBytes = byteLength(renderMessage(emptyLayout));
    const allowedBodyBytes = maxBytes - fixedBytes;

    state[targetIndex] = {
      ...state[targetIndex],
      body: truncateBody(state[targetIndex].body, allowedBodyBytes),
    };
    message = renderMessage(state);
  }

  return message;
}
