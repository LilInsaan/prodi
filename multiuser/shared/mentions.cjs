// Mentions in text and HTML. Text: @[Name](user:<uuid>) or @[Name](team:<uuid>). HTML: data-mention="user:<uuid>".
'use strict';

const TEXT = /@\[[^\]\n]{0,200}\]\((user|team):([0-9a-f-]{36})\)/g;
const HTML = /data-mention="(user|team):([0-9a-f-]{36})"/g;

function parseMentions(...sources) {
  const found = new Map();
  for (const source of sources) {
    if (typeof source !== 'string' || !source) continue;
    for (const re of [TEXT, HTML]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(source))) found.set(`${m[1]}:${m[2]}`, { type: m[1], id: m[2] });
    }
  }
  return [...found.values()];
}

const mentionText = (type, id, name) => `@[${String(name).replace(/[\]\n]/g, '')}](${type}:${id})`;

module.exports = { parseMentions, mentionText };
