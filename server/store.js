import fs from 'fs';
import path from 'path';

export function createDiskStore(filePath, defaultValue) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  function read() {
    for (const candidate of [filePath, `${filePath}.bak`]) {
      try {
        if (fs.existsSync(candidate)) {
          return JSON.parse(fs.readFileSync(candidate, 'utf8'));
        }
      } catch {}
    }
    return structuredClone(defaultValue);
  }

  function write(data) {
    const json = JSON.stringify(data, null, 2);
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, json, 'utf8');
    try {
      if (fs.existsSync(filePath)) fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch {}
    fs.renameSync(tmp, filePath);
  }

  return { read, write };
}
