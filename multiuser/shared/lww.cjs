// The one merge rule, shared by the server and the app: per-field last writer wins by clock stamp.
'use strict';

// row: current values (object, may be empty); clocks: {field: stamp}; fields: incoming values; stamp: the op's clock.
// Returns the fields that won, the new clocks, and the fields that lost with a different value (for conflict records).
function mergeFields(row, clocks, fields, stamp) {
  const won = {};
  const lost = {};
  const next = { ...clocks };
  for (const [field, value] of Object.entries(fields)) {
    const current = next[field];
    if (!current || stamp > current) { won[field] = value; next[field] = stamp; } else if (stamp !== current && !same(row[field], value)) lost[field] = value;
  }
  return { won, lost, clocks: next };
}

function same(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  return JSON.stringify(a) === JSON.stringify(b);
}

module.exports = { mergeFields, same };
