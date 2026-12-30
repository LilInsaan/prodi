// Electron's asar integrity: SHA256 of the archive's JSON header string.
const fs = require('fs'), crypto = require('crypto');
const fd = fs.openSync(process.argv[2], 'r');
const sizeBuf = Buffer.alloc(8); fs.readSync(fd, sizeBuf, 0, 8, 0);
const headerPickleSize = sizeBuf.readUInt32LE(4);
const buf = Buffer.alloc(headerPickleSize); fs.readSync(fd, buf, 0, headerPickleSize, 8);
const strLen = buf.readInt32LE(4);
const header = buf.slice(8, 8 + strLen).toString();
console.log(crypto.createHash('sha256').update(header).digest('hex'));
