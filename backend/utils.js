const fs = require('fs');
const path = require('path');

const dataFilePath = path.join(__dirname, '..', 'data', 'db.json');
const seedFilePath = path.join(__dirname, '..', 'data', 'seed.json');

function ensureDataFile() {
  if (!fs.existsSync(dataFilePath)) {
    const seed = fs.readFileSync(seedFilePath, 'utf8');
    fs.writeFileSync(dataFilePath, seed, 'utf8');
  }
}

function readDb() {
  ensureDataFile();
  const raw = fs.readFileSync(dataFilePath, 'utf8');
  return JSON.parse(raw);
}

function writeDb(data) {
  fs.writeFileSync(dataFilePath, JSON.stringify(data, null, 2), 'utf8');
}

function nowIso() {
  return new Date().toISOString();
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function genId(prefix) {
  return prefix + '_' + Date.now();
}

function toMinutes(timeText) {
  const [hourText, minuteText] = timeText.split(':');
  return Number(hourText) * 60 + Number(minuteText);
}

function isValidTimeText(timeText) {
  if (!/^\d{2}:\d{2}$/.test(String(timeText || ''))) {
    return false;
  }

  const [hourText, minuteText] = String(timeText).split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  return Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function isSameOrAfter(a, b) {
  return toMinutes(a) >= toMinutes(b);
}

function overlaps(startA, endA, startB, endB) {
  return toMinutes(startA) < toMinutes(endB) && toMinutes(endA) > toMinutes(startB);
}

function startOfTodayString() {
  return formatLocalDate(new Date());
}

function dayDiff(dateText) {
  const today = new Date(startOfTodayString() + 'T00:00:00');
  const target = new Date(dateText + 'T00:00:00');
  const diff = target.getTime() - today.getTime();
  return Math.floor(diff / (24 * 60 * 60 * 1000));
}

module.exports = {
  ensureDataFile,
  readDb,
  writeDb,
  nowIso,
  genId,
  toMinutes,
  isValidTimeText,
  isSameOrAfter,
  overlaps,
  startOfTodayString,
  dayDiff,
  formatLocalDate,
};
