import {existsSync, readFileSync} from 'node:fs';

export const displayVersion = (version) => {
  const [yy, mm, packed] = version.split('.').map(Number);
  const pad = (n, width) => String(n).padStart(width, '0');
  return `${pad(yy, 2)}.${pad(mm, 2)}.${pad(Math.floor(packed / 1000), 2)}.${pad(packed % 1000, 3)}`;
};

export const nextVersion = (current, date = new Date()) => {
  const yy = date.getFullYear() % 100;
  const mm = date.getMonth() + 1;
  const day = date.getDate();
  const parts = String(current).split('.').map(Number);
  const sameDay = parts.length === 3 && parts[0] === yy && parts[1] === mm && Math.floor(parts[2] / 1000) === day;
  const nextBuild = sameDay ? (parts[2] % 1000) + 1 : 1;
  if (nextBuild > 999) throw new Error('more than 999 builds in one day');
  const candidate = `${yy}.${mm}.${day * 1000 + nextBuild}`;
  const validPrior = parts.length === 3 && parts.every(Number.isInteger);
  if (validPrior && (yy < parts[0] || (yy === parts[0] && mm < parts[1]) || (yy === parts[0] && mm === parts[1] && day < Math.floor(parts[2] / 1000)))) {
    throw new Error('date would move version backwards');
  }
  return candidate;
};

// Every file that holds the version, and the line it is on.
const fields = {
  'package.json': /^  "version": "([^"]+)"/m,
  'package.blood': /^    version: "([^"]+)"/m,
};

export function plan(current, next) {
  return Object.entries(fields).map(([path, pattern]) => {
    const before = readFileSync(path, 'utf8');
    const match = pattern.exec(before);
    if (!match || match[1] !== current) throw Error(path + ': expected version ' + current);
    return {path, before, after: before.replace(pattern, line => line.replace(current, next))};
  }).concat(['package-lock.json'].filter(path => existsSync(path)).map(path => {
    const before = readFileSync(path, 'utf8');
    const lock = JSON.parse(before);
    lock.version = next;
    if (lock.packages?.['']) lock.packages[''].version = next;
    return {path, before, after: JSON.stringify(lock, null, 2) + '\n'};
  }));
}
