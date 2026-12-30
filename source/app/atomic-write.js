// Writing files so that a crash, a power cut or a full disk never leaves a half written one: the text goes to a temporary file
// next to the target, and only a finished file takes the target's place. A failed write removes its temporary file and throws.
// Plain functions with no Electron in them.
const fs = require('node:fs');

const temporaryOf = (file) => file + '.writing';

function replaceWith(file, make) {
  const temporary = temporaryOf(file);
  try {
    make(temporary);
    fs.renameSync(temporary, file);
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch {}
    throw error;
  }
}

// durable: wait until the bytes are on the disk before the old file goes (used for the document itself).
function writeFileAtomically(file, text, { durable = false, mode = 0o600 } = {}) {
  replaceWith(file, (temporary) => {
    const handle = fs.openSync(temporary, 'w', mode);
    try {
      fs.writeFileSync(handle, text);
      if (durable) fs.fsyncSync(handle);
    } finally { fs.closeSync(handle); }
  });
}

function copyFileAtomically(from, to, mode) {
  replaceWith(to, (temporary) => {
    fs.copyFileSync(from, temporary);
    if (mode !== undefined) fs.chmodSync(temporary, mode);
  });
}

module.exports = { writeFileAtomically, copyFileAtomically, temporaryOf };
