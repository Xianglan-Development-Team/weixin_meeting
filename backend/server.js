const express = require('express');
const cors = require('cors');
const https = require('https');
const {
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
} = require('./utils');

ensureDataFile();

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());

function ok(res, data, message = 'ok') {
  res.json({ success: true, message, data });
}

function fail(res, message, code = 400) {
  res.status(code).json({ success: false, message, data: null });
}

function getRequestUserId(req) {
  return String(req.headers['x-user-id'] || '').trim();
}

function getRequestUser(db, req) {
  const userId = getRequestUserId(req);
  if (!userId) {
    return null;
  }

  return db.users.find((item) => item.id === userId) || null;
}

function requireUser(db, req, res) {
  const user = getRequestUser(db, req);
  if (!user) {
    fail(res, '当前请求缺少有效用户身份', 401);
    return null;
  }

  return user;
}

function ensureSameUser(res, currentUser, targetUserId, message) {
  const normalizedTargetUserId = String(targetUserId || '').trim();
  if (!normalizedTargetUserId) {
    return currentUser.id;
  }

  if (normalizedTargetUserId !== currentUser.id) {
    fail(res, message, 403);
    return null;
  }

  return currentUser.id;
}

function requireAdmin(db, req, res) {
  const user = requireUser(db, req, res);
  if (!user) {
    return null;
  }

  if (user.role !== 'admin') {
    fail(res, '当前用户无管理员权限', 403);
    return null;
  }

  return user;
}

function getRule(db) {
  return db.booking_rules[0];
}

function getWechatConfig() {
  const appId = String(process.env.WECHAT_APP_ID || process.env.WX_APP_ID || '').trim();
  const appSecret = String(process.env.WECHAT_APP_SECRET || process.env.WX_APP_SECRET || '').trim();

  return {
    appId,
    appSecret,
    enabled: Boolean(appId && appSecret),
  };
}

function requestJson(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (response) => {
        let body = '';

        response.on('data', (chunk) => {
          body += chunk;
        });

        response.on('end', () => {
          try {
            resolve(JSON.parse(body || '{}'));
          } catch (error) {
            reject(new Error('微信登录响应解析失败'));
          }
        });
      })
      .on('error', () => {
        reject(new Error('微信登录请求失败'));
      });
  });
}

async function exchangeWechatCode(code) {
  const config = getWechatConfig();
  if (!config.enabled) {
    throw new Error('未配置微信登录凭据，请使用开发联调身份登录或配置 WECHAT_APP_ID / WECHAT_APP_SECRET');
  }

  const query = new URLSearchParams({
    appid: config.appId,
    secret: config.appSecret,
    js_code: String(code || '').trim(),
    grant_type: 'authorization_code',
  });
  const payload = await requestJson(`https://api.weixin.qq.com/sns/jscode2session?${query.toString()}`);

  if (payload.errcode) {
    throw new Error(payload.errmsg || '微信登录失败');
  }

  if (!payload.openid) {
    throw new Error('未获取到有效 openid');
  }

  return payload;
}

function toClientUser(user) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    department: user.department,
    phone: user.phone,
  };
}

function validateUserProfilePayload(payload) {
  const name = String(payload.name || '').trim();
  const department = String(payload.department || '').trim();
  const phone = String(payload.phone || '').trim();

  if (!name) {
    return { ok: false, message: '姓名不能为空' };
  }

  if (name.length > 20) {
    return { ok: false, message: '姓名不能超过 20 个字符' };
  }

  if (department.length > 30) {
    return { ok: false, message: '部门不能超过 30 个字符' };
  }

  if (phone && !/^1\d{10}$/.test(phone)) {
    return { ok: false, message: '手机号格式不正确' };
  }

  return {
    ok: true,
    value: {
      name,
      department,
      phone,
    },
  };
}

function buildUserName(openId) {
  const suffix = String(openId || '').slice(-6) || '000000';
  return `微信用户${suffix}`;
}

function getAdminBindConfig() {
  return {
    openIds: String(process.env.ADMIN_OPEN_IDS || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    phones: String(process.env.ADMIN_PHONES || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  };
}

function shouldGrantAdminByOpenId(openId) {
  const config = getAdminBindConfig();
  return config.openIds.includes(String(openId || '').trim());
}

function shouldGrantAdminByPhone(phone) {
  const config = getAdminBindConfig();
  return config.phones.includes(String(phone || '').trim());
}

function shouldGrantAdminIdentity({ openId, phone }) {
  return shouldGrantAdminByOpenId(openId) || shouldGrantAdminByPhone(phone);
}

function detectAutoAdminSource({ openId, phone }) {
  if (shouldGrantAdminByOpenId(openId)) {
    return 'openid';
  }

  if (shouldGrantAdminByPhone(phone)) {
    return 'phone';
  }

  return '';
}

function canApplyAutoAdmin(user) {
  return !user || user.role_source !== 'manual';
}

function buildAuthGuide() {
  const wechatConfig = getWechatConfig();
  const adminConfig = getAdminBindConfig();
  const wechatLoginEnabled = wechatConfig.enabled;
  const adminBindingEnabled = adminConfig.openIds.length > 0 || adminConfig.phones.length > 0;

  return {
    wechatLoginEnabled,
    adminBindingEnabled,
    tips: wechatLoginEnabled
      ? [
          '请使用微信账号登录，系统会自动识别当前账号的可用权限。',
          adminBindingEnabled ? '已开通管理权限识别，命中 openid 或手机号授权名单的账号登录后可直接进入管理端。' : '当前账号若无管理权限，将默认以普通用户身份进入系统。',
        ]
      : [
          '当前环境未配置真实微信凭据，登录时会自动回退为本地 openid 模拟方式，便于开发者工具联调。',
          '如需启用真实微信登录，需补齐服务器 HTTPS、合法域名和小程序登录配置。',
        ],
  };
}

function resolveDemoOpenId(code) {
  const customOpenId = String(process.env.LOCAL_WECHAT_OPEN_ID || '').trim();
  if (customOpenId) {
    return customOpenId;
  }

  const forcedRole = String(process.env.LOCAL_WECHAT_ROLE || 'user').trim().toLowerCase();
  if (forcedRole === 'admin') {
    return 'demo-admin-openid';
  }

  const normalized = String(code || '').trim().toLowerCase();

  if (!normalized) {
    return 'demo-user-openid';
  }

  if (normalized.includes('admin')) {
    return 'demo-admin-openid';
  }

  return 'demo-user-openid';
}

function maskOpenId(openId) {
  const value = String(openId || '').trim();
  if (!value) {
    return '未绑定';
  }

  if (value.length <= 8) {
    return `${value.slice(0, 2)}***${value.slice(-2)}`;
  }

  return `${value.slice(0, 4)}***${value.slice(-4)}`;
}

function hasReservationEnded(reservation, now = nowLocalParts()) {
  if (!reservation || !reservation.reservation_date || !reservation.end_time) {
    return false;
  }

  if (reservation.reservation_date < now.date) {
    return true;
  }

  if (reservation.reservation_date > now.date) {
    return false;
  }

  return toMinutes(reservation.end_time) <= toMinutes(now.time);
}

function getReservationDisplayStatus(reservation, now = nowLocalParts()) {
  if (!reservation) {
    return '';
  }

  if (reservation.status === 'booked' && hasReservationEnded(reservation, now)) {
    return 'completed';
  }

  if (
    reservation.status === 'booked' &&
    reservation.reservation_date === now.date &&
    toMinutes(reservation.start_time) <= toMinutes(now.time) &&
    toMinutes(now.time) < toMinutes(reservation.end_time)
  ) {
    return 'in_progress';
  }

  return reservation.status;
}

function enrichReservation(db, reservation) {
  const room = db.meeting_rooms.find((item) => item.id === reservation.room_id) || null;
  const user = db.users.find((item) => item.id === reservation.user_id) || null;

  return {
    ...reservation,
    status: getReservationDisplayStatus(reservation),
    raw_status: reservation.status,
    room,
    user,
  };
}

function matchKeyword(values, keyword) {
  if (!keyword) {
    return true;
  }

  const normalized = String(keyword).toLowerCase();
  return values.some((value) => String(value || '').toLowerCase().includes(normalized));
}

function sortReservations(list) {
  return list.sort((a, b) => {
    if (a.reservation_date === b.reservation_date) {
      return toMinutes(a.start_time) - toMinutes(b.start_time);
    }

    return a.reservation_date < b.reservation_date ? 1 : -1;
  });
}

function nowLocalParts() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hour = String(now.getHours()).padStart(2, '0');
  const minute = String(now.getMinutes()).padStart(2, '0');

  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  };
}

function weekdayOfDate(dateText) {
  return new Date(`${dateText}T00:00:00`).getDay();
}

function specialLockToView(rule) {
  return {
    id: rule.id,
    title: rule.title || '特殊锁定',
    start_time: rule.start_time,
    end_time: rule.end_time,
    reason: rule.reason || '',
  };
}

function getRoomSpecialLocks(db, room, date) {
  return (db.special_rules || [])
    .filter((rule) => rule && rule.enabled !== false)
    .filter((rule) => rule.type === 'locked')
    .filter((rule) => rule.room_id === room.id)
    .filter((rule) => {
      if (rule.date) {
        return rule.date === date;
      }

      if (rule.mode === 'weekly') {
        return Number(rule.weekday) === weekdayOfDate(date);
      }

      return false;
    })
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
}

function isLockedAtTime(db, room, date, timeText) {
  return getRoomSpecialLocks(db, room, date).some(
    (rule) => toMinutes(timeText) >= toMinutes(rule.start_time) && toMinutes(timeText) < toMinutes(rule.end_time)
  );
}

function overlapsSpecialLock(db, room, date, startTime, endTime) {
  return getRoomSpecialLocks(db, room, date).find((rule) =>
    overlaps(rule.start_time, rule.end_time, startTime, endTime)
  );
}

function roomStatusForDate(db, room, date) {
  if (room.status !== 'available') {
    return room.status;
  }

  const bookedReservations = db.reservations.filter(
    (item) => item.room_id === room.id && item.reservation_date === date && item.status === 'booked'
  );

  const now = nowLocalParts();
  if (date === now.date && isLockedAtTime(db, room, date, now.time)) {
    return 'locked';
  }

  if (date === now.date) {
    const currentMinutes = toMinutes(now.time);
    const usingNow = bookedReservations.some(
      (item) => toMinutes(item.start_time) <= currentMinutes && currentMinutes < toMinutes(item.end_time)
    );

    if (usingNow) {
      return 'in_use';
    }

    const hasUpcomingReservation = bookedReservations.some((item) => toMinutes(item.start_time) > currentMinutes);
    return hasUpcomingReservation ? 'reserved' : 'available';
  }

  return bookedReservations.length > 0 ? 'reserved' : 'available';
}

function decorateRoomForDate(db, room, date) {
  const specialLocks = getRoomSpecialLocks(db, room, date).map(specialLockToView);

  return {
    ...room,
    display_status: roomStatusForDate(db, room, date),
    has_special_lock: specialLocks.length > 0,
    special_locks: specialLocks,
  };
}

function roomDisplayPriority(status) {
  if (status === 'available') return 0;
  if (status === 'reserved') return 1;
  if (status === 'in_use') return 2;
  if (status === 'locked') return 3;
  if (status === 'maintenance') return 4;
  if (status === 'disabled') return 5;
  return 6;
}

function appendRecommendation(rooms, attendeeCount) {
  if (!Number.isFinite(attendeeCount) || attendeeCount <= 0 || rooms.length === 0) {
    return rooms.map((room) => ({
      ...room,
      recommended: false,
      recommend_reason: '',
    }));
  }

  const sortedRooms = rooms
    .slice()
    .sort((a, b) => {
      const statusDiff = roomDisplayPriority(a.display_status) - roomDisplayPriority(b.display_status);
      if (statusDiff !== 0) {
        return statusDiff;
      }

      const gapDiff = Math.abs(a.capacity - attendeeCount) - Math.abs(b.capacity - attendeeCount);
      if (gapDiff !== 0) {
        return gapDiff;
      }

      return a.capacity - b.capacity;
    })
    .map((room, index) => ({
      ...room,
      recommended: index === 0,
      recommend_reason:
        index === 0
          ? room.display_status === 'available'
            ? '容量最贴合当前参会人数，且当前日期可优先预约。'
            : '容量最贴合当前参会人数，但当前日期已有占用或限制，请结合详情确认时段。'
          : '',
    }));

  return sortedRooms;
}

function parseDateText(dateText) {
  return new Date(`${dateText}T00:00:00`);
}

function dateTextFromDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysToDateText(dateText, days) {
  const date = parseDateText(dateText);
  date.setDate(date.getDate() + days);
  return dateTextFromDate(date);
}

function weekdayText(dateText) {
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][weekdayOfDate(dateText)] || '';
}

function shortDateText(dateText) {
  const [, month, day] = String(dateText).split('-');
  return `${month}-${day}`;
}

function buildWeekDateList(dateText) {
  const weekday = weekdayOfDate(dateText);
  const startOffset = weekday === 0 ? -6 : 1 - weekday;

  return Array.from({ length: 7 }).map((_, index) => addDaysToDateText(dateText, startOffset + index));
}

function buildMonthDateList(dateText) {
  const date = parseDateText(dateText);
  const year = date.getFullYear();
  const month = date.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();

  return Array.from({ length: lastDay }).map((_, index) => {
    const day = String(index + 1).padStart(2, '0');
    return `${year}-${String(month + 1).padStart(2, '0')}-${day}`;
  });
}

function getBookedReservationsForRoomDate(db, roomId, date) {
  return db.reservations
    .filter((item) => item.room_id === roomId && item.reservation_date === date && item.status === 'booked')
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time));
}

function buildCalendarDayRooms(db, date, selectedRoomId) {
  return db.meeting_rooms
    .map((room) => {
      const decoratedRoom = decorateRoomForDate(db, room, date);
      const reservations = getBookedReservationsForRoomDate(db, room.id, date).map((item) => {
        const enriched = enrichReservation(db, item);
        return {
          id: enriched.id,
          title: enriched.title,
          start_time: enriched.start_time,
          end_time: enriched.end_time,
          user_name: enriched.user ? enriched.user.name : '未知用户',
        };
      });

      return {
        id: decoratedRoom.id,
        name: decoratedRoom.name,
        location: decoratedRoom.location,
        capacity: decoratedRoom.capacity,
        display_status: decoratedRoom.display_status,
        reservation_count: reservations.length,
        reservations,
        has_special_lock: decoratedRoom.has_special_lock,
        special_locks: decoratedRoom.special_locks,
        selected: Boolean(selectedRoomId && decoratedRoom.id === selectedRoomId),
      };
    })
    .sort((a, b) => {
      if (a.selected && !b.selected) {
        return -1;
      }

      if (!a.selected && b.selected) {
        return 1;
      }

      return a.id.localeCompare(b.id);
    });
}

function buildCalendarDays(db, view, dateText, selectedRoomId) {
  const dates = view === 'month' ? buildMonthDateList(dateText) : buildWeekDateList(dateText);
  const today = startOfTodayString();

  return dates.map((currentDate) => ({
    date: currentDate,
    short_label: shortDateText(currentDate),
    week_label: weekdayText(currentDate),
    is_today: currentDate === today,
    rooms: buildCalendarDayRooms(db, currentDate, selectedRoomId),
  }));
}

function normalizeEquipment(input) {
  if (Array.isArray(input)) {
    return input.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(input || '')
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateRoomPayload(payload) {
  const name = String(payload.name || '').trim();
  const location = String(payload.location || '').trim();
  const floor = String(payload.floor || '').trim();
  const capacity = Number(payload.capacity);
  const status = String(payload.status || 'available').trim();
  const description = String(payload.description || '').trim();
  const remarks = String(payload.remarks || '').trim();
  const faultNote = String(payload.faultNote || payload.fault_note || '').trim();
  const equipment = normalizeEquipment(payload.equipment);

  if (!name) {
    return { ok: false, message: '会议室名称不能为空' };
  }

  if (!location) {
    return { ok: false, message: '会议室位置不能为空' };
  }

  if (!floor) {
    return { ok: false, message: '楼层不能为空' };
  }

  if (!Number.isFinite(capacity) || capacity <= 0) {
    return { ok: false, message: '会议室容量必须大于 0' };
  }

  if (!['available', 'maintenance', 'disabled'].includes(status)) {
    return { ok: false, message: '会议室状态不合法' };
  }

  return {
    ok: true,
    value: {
      name,
      location,
      floor,
      capacity,
      equipment,
      status,
      description,
      remarks,
      fault_note: faultNote,
      cover_image: String(payload.coverImage || payload.cover_image || '').trim(),
    },
  };
}

function validateRulePayload(payload) {
  const startHour = String(payload.startHour || payload.start_hour || '').trim();
  const endHour = String(payload.endHour || payload.end_hour || '').trim();
  const maxDaysInAdvance = Number(payload.maxDaysInAdvance || payload.max_days_in_advance);
  const maxDurationMinutes = Number(payload.maxDurationMinutes || payload.max_duration_minutes);

  if (!isValidTimeText(startHour) || !isValidTimeText(endHour)) {
    return { ok: false, message: '开放时间格式不正确' };
  }

  if (toMinutes(startHour) >= toMinutes(endHour)) {
    return { ok: false, message: '开始时间必须早于结束时间' };
  }

  if (!Number.isInteger(maxDaysInAdvance) || maxDaysInAdvance < 0) {
    return { ok: false, message: '提前预约天数必须为 0 或正整数' };
  }

  if (!Number.isInteger(maxDurationMinutes) || maxDurationMinutes <= 0) {
    return { ok: false, message: '单次最长时长必须为正整数分钟' };
  }

  return {
    ok: true,
    value: {
      start_hour: startHour,
      end_hour: endHour,
      max_days_in_advance: maxDaysInAdvance,
      max_duration_minutes: maxDurationMinutes,
      allow_continuous_booking: true,
    },
  };
}

function isValidDateText(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
    return false;
  }

  return !Number.isNaN(parseDateText(String(value)).getTime());
}

function validateSpecialRulePayload(db, payload) {
  const roomId = String(payload.roomId || payload.room_id || '').trim();
  const mode = String(payload.mode || 'weekly').trim();
  const weekday = Number(payload.weekday);
  const date = String(payload.date || '').trim();
  const startTime = String(payload.startTime || payload.start_time || '').trim();
  const endTime = String(payload.endTime || payload.end_time || '').trim();
  const title = String(payload.title || '').trim();
  const reason = String(payload.reason || '').trim();
  const enabled = payload.enabled !== undefined ? Boolean(payload.enabled) : true;

  if (!roomId) {
    return { ok: false, message: '请选择会议室' };
  }

  if (!db.meeting_rooms.some((item) => item.id === roomId)) {
    return { ok: false, message: '会议室不存在' };
  }

  if (!['weekly', 'date'].includes(mode)) {
    return { ok: false, message: '特殊时段类型不合法' };
  }

  if (!isValidTimeText(startTime) || !isValidTimeText(endTime)) {
    return { ok: false, message: '特殊时段时间格式不正确' };
  }

  if (toMinutes(startTime) >= toMinutes(endTime)) {
    return { ok: false, message: '特殊时段开始时间必须早于结束时间' };
  }

  if (mode === 'weekly' && (!Number.isInteger(weekday) || weekday < 0 || weekday > 6)) {
    return { ok: false, message: '每周锁定的星期设置不正确' };
  }

  if (mode === 'date' && !isValidDateText(date)) {
    return { ok: false, message: '指定日期格式不正确' };
  }

  return {
    ok: true,
    value: {
      type: 'locked',
      room_id: roomId,
      mode,
      weekday: mode === 'weekly' ? weekday : null,
      date: mode === 'date' ? date : '',
      start_time: startTime,
      end_time: endTime,
      title: title || '特殊锁定',
      reason: reason || '当前时段已被管理员锁定，暂不可预约。',
      enabled,
    },
  };
}

function overlapMinutes(startA, endA, startB, endB) {
  return Math.max(0, Math.min(toMinutes(endA), toMinutes(endB)) - Math.max(toMinutes(startA), toMinutes(startB)));
}

function enumerateDateRange(startDate, endDate) {
  const dates = [];
  let currentDate = startDate;

  while (currentDate <= endDate) {
    dates.push(currentDate);
    currentDate = addDaysToDateText(currentDate, 1);
  }

  return dates;
}

function buildStatsRange(query) {
  const today = startOfTodayString();
  const startDate = String(query.startDate || `${today.slice(0, 7)}-01`).trim();
  const endDate = String(query.endDate || today).trim();

  if (!isValidDateText(startDate) || !isValidDateText(endDate)) {
    return { ok: false, message: '统计日期格式不正确' };
  }

  if (startDate > endDate) {
    return { ok: false, message: '统计开始日期不能晚于结束日期' };
  }

  return {
    ok: true,
    value: {
      startDate,
      endDate,
    },
  };
}

function buildAdminStats(db, startDate, endDate) {
  const rule = getRule(db);
  const openMinutesPerDay = Math.max(0, toMinutes(rule.end_hour) - toMinutes(rule.start_hour));
  const dates = enumerateDateRange(startDate, endDate);
  const overallPeakMap = {};
  let totalUsageMinutes = 0;
  let totalAvailableMinutes = 0;

  const rooms = db.meeting_rooms.map((room) => {
    let usageCount = 0;
    let usageMinutes = 0;
    let availableMinutes = 0;
    const roomPeakMap = {};

    dates.forEach((date) => {
      const lockMinutes = getRoomSpecialLocks(db, room, date).reduce(
        (sum, lock) => sum + overlapMinutes(rule.start_hour, rule.end_hour, lock.start_time, lock.end_time),
        0
      );
      availableMinutes += Math.max(0, openMinutesPerDay - lockMinutes);

      const reservations = getBookedReservationsForRoomDate(db, room.id, date);
      usageCount += reservations.length;
      reservations.forEach((item) => {
        const minutes = toMinutes(item.end_time) - toMinutes(item.start_time);
        usageMinutes += minutes;
        const slot = `${item.start_time.slice(0, 2)}:00`;
        roomPeakMap[slot] = (roomPeakMap[slot] || 0) + 1;
        overallPeakMap[slot] = (overallPeakMap[slot] || 0) + 1;
      });
    });

    totalUsageMinutes += usageMinutes;
    totalAvailableMinutes += availableMinutes;

    const peakSlot = Object.entries(roomPeakMap).sort((a, b) => b[1] - a[1])[0] || null;

    return {
      id: room.id,
      name: room.name,
      location: room.location,
      usage_count: usageCount,
      usage_minutes: usageMinutes,
      available_minutes: availableMinutes,
      usage_rate: availableMinutes > 0 ? Number(((usageMinutes / availableMinutes) * 100).toFixed(1)) : 0,
      peak_slot: peakSlot ? peakSlot[0] : '--',
      special_rule_count: (db.special_rules || []).filter((item) => item.room_id === room.id && item.enabled !== false).length,
      fault_note: room.fault_note || '',
      status: room.status,
    };
  });

  const overallPeak = Object.entries(overallPeakMap).sort((a, b) => b[1] - a[1])[0] || null;

  return {
    start_date: startDate,
    end_date: endDate,
    total_reservations: rooms.reduce((sum, room) => sum + room.usage_count, 0),
    total_usage_minutes: totalUsageMinutes,
    overall_usage_rate: totalAvailableMinutes > 0 ? Number(((totalUsageMinutes / totalAvailableMinutes) * 100).toFixed(1)) : 0,
    peak_slot: overallPeak ? overallPeak[0] : '--',
    rooms: rooms.slice().sort((a, b) => b.usage_minutes - a.usage_minutes || a.name.localeCompare(b.name)),
    ranking: rooms
      .slice()
      .sort((a, b) => b.usage_minutes - a.usage_minutes || a.name.localeCompare(b.name))
      .map((item, index) => ({
        rank: index + 1,
        id: item.id,
        name: item.name,
        usage_minutes: item.usage_minutes,
        usage_rate: item.usage_rate,
        usage_count: item.usage_count,
      })),
  };
}

app.get('/api/dashboard', (req, res) => {
  const db = readDb();
  const today = startOfTodayString();
  const rooms = db.meeting_rooms.map((room) => {
    const decoratedRoom = decorateRoomForDate(db, room, today);
    return {
      id: decoratedRoom.id,
      name: decoratedRoom.name,
      location: decoratedRoom.location,
      status: decoratedRoom.display_status,
      has_special_lock: decoratedRoom.has_special_lock,
      special_locks: decoratedRoom.special_locks,
    };
  });

  const todayReservations = db.reservations
    .filter((item) => item.reservation_date === today && item.status === 'booked')
    .map((item) => enrichReservation(db, item));

  const availableCount = rooms.filter((item) => item.status === 'available').length;

  ok(res, {
    today,
    availableCount,
    rooms,
    todayReservations,
  });
});

app.get('/api/auth/config', (req, res) => {
  return ok(res, buildAuthGuide());
});

app.post('/api/auth/login', async (req, res) => {
  const db = readDb();
  const code = String(req.body.code || '').trim();

  try {
    if (!code) {
      return fail(res, '缺少微信登录 code');
    }

    let session;
    let loginMode = 'wechat';
    if (getWechatConfig().enabled) {
      session = await exchangeWechatCode(code);
    } else {
      session = {
        openid: resolveDemoOpenId(code),
      };
      loginMode = 'local-wechat-mock';
    }

    let user = db.users.find((item) => item.open_id === session.openid);

    if (!user) {
      const now = nowIso();
      const autoAdminSource = detectAutoAdminSource({ openId: session.openid, phone: '' });
      const role = autoAdminSource ? 'admin' : 'user';
      user = {
        id: genId('user'),
        open_id: session.openid,
        name: buildUserName(session.openid),
        department: '待完善',
        role,
        role_source: autoAdminSource || 'default',
        phone: '',
        created_at: now,
        updated_at: now,
      };
      db.users.push(user);
      writeDb(db);
    } else {
      const autoAdminSource = detectAutoAdminSource({ openId: session.openid, phone: user.phone });
      if (autoAdminSource && canApplyAutoAdmin(user) && user.role !== 'admin') {
        user.role = 'admin';
        user.role_source = autoAdminSource;
        user.updated_at = nowIso();
        writeDb(db);
      }
    }

    return ok(
      res,
      {
        user: toClientUser(user),
        loginMode,
      },
      '登录成功'
    );
  } catch (error) {
    return fail(res, error.message || '登录失败');
  }
});

app.get('/api/users/me', (req, res) => {
  const db = readDb();
  const user = requireUser(db, req, res);
  if (!user) {
    return;
  }

  return ok(res, {
    ...toClientUser(user),
    openIdMask: maskOpenId(user.open_id),
  });
});

app.put('/api/users/me', (req, res) => {
  const db = readDb();
  const user = requireUser(db, req, res);
  if (!user) {
    return;
  }

  const checked = validateUserProfilePayload(req.body || {});
  if (!checked.ok) {
    return fail(res, checked.message);
  }

  user.name = checked.value.name;
  user.department = checked.value.department;
  user.phone = checked.value.phone;
  const autoAdminSource = detectAutoAdminSource({ openId: user.open_id, phone: user.phone });
  if (autoAdminSource && canApplyAutoAdmin(user) && user.role !== 'admin') {
    user.role = 'admin';
    user.role_source = autoAdminSource;
  }
  user.updated_at = nowIso();
  writeDb(db);

  return ok(
    res,
    {
      ...toClientUser(user),
      openIdMask: maskOpenId(user.open_id),
    },
    '资料更新成功'
  );
});

app.get('/api/rooms', (req, res) => {
  const db = readDb();
  const date = req.query.date || startOfTodayString();
  const capacity = Number(req.query.capacity || 0);
  const floor = req.query.floor || '';
  const keyword = (req.query.keyword || '').trim();
  const status = String(req.query.status || '').trim();

  const rooms = appendRecommendation(
    db.meeting_rooms
    .filter((room) => room.capacity >= capacity)
    .filter((room) => (floor ? room.floor === floor : true))
    .filter((room) => {
      if (!keyword) {
        return true;
      }

      return matchKeyword([room.name, room.location, room.description, room.remarks], keyword);
    })
    .map((room) => decorateRoomForDate(db, room, date))
    .filter((room) => (status ? room.display_status === status : true)),
    capacity
  );

  ok(res, rooms);
});

app.get('/api/rooms/:id', (req, res) => {
  const db = readDb();
  const date = req.query.date || startOfTodayString();
  const room = db.meeting_rooms.find((item) => item.id === req.params.id);

  if (!room) {
    return fail(res, '会议室不存在', 404);
  }

  const reservations = db.reservations
    .filter((item) => item.room_id === room.id && item.reservation_date === date)
    .sort((a, b) => toMinutes(a.start_time) - toMinutes(b.start_time))
    .map((item) => enrichReservation(db, item));

  return ok(res, {
    ...decorateRoomForDate(db, room, date),
    reservations,
  });
});

app.get('/api/calendar', (req, res) => {
  const db = readDb();
  const view = String(req.query.view || 'week').trim();
  const date = String(req.query.date || startOfTodayString()).trim();
  const roomId = String(req.query.roomId || '').trim();

  if (!['week', 'month'].includes(view)) {
    return fail(res, '日历视图类型不正确');
  }

  if (roomId && !db.meeting_rooms.some((item) => item.id === roomId)) {
    return fail(res, '会议室不存在', 404);
  }

  return ok(res, {
    view,
    date,
    roomId,
    roomOptions: db.meeting_rooms.map((item) => ({
      id: item.id,
      name: item.name,
    })),
    days: buildCalendarDays(db, view, date, roomId),
  });
});

app.get('/api/reservations', (req, res) => {
  const db = readDb();
  const currentUser = requireUser(db, req, res);
  if (!currentUser) {
    return;
  }

  const userId = ensureSameUser(res, currentUser, req.query.userId, '无权查看其他用户的预约');
  if (!userId) {
    return;
  }

  const reservations = db.reservations
    .filter((item) => item.user_id === userId)
    .sort((a, b) => {
      if (a.reservation_date === b.reservation_date) {
        return toMinutes(a.start_time) - toMinutes(b.start_time);
      }
      return a.reservation_date < b.reservation_date ? 1 : -1;
    })
    .map((item) => enrichReservation(db, item));

  return ok(res, reservations);
});

app.post('/api/reservations', (req, res) => {
  const db = readDb();
  const currentUser = requireUser(db, req, res);
  if (!currentUser) {
    return;
  }

  const {
    roomId,
    userId,
    title,
    reservationDate,
    startTime,
    endTime,
    attendeeCount,
    purpose,
  } = req.body;

  if (!roomId || !userId || !title || !reservationDate || !startTime || !endTime || !attendeeCount) {
    return fail(res, '缺少必要参数');
  }

  const bookingUserId = ensureSameUser(res, currentUser, userId, '不能为其他用户创建预约');
  if (!bookingUserId) {
    return;
  }

  const room = db.meeting_rooms.find((item) => item.id === roomId);
  const user = db.users.find((item) => item.id === bookingUserId);
  const rule = getRule(db);

  if (!room) {
    return fail(res, '会议室不存在', 404);
  }

  if (!user) {
    return fail(res, '用户不存在', 404);
  }

  if (room.status !== 'available') {
    return fail(res, '会议室当前不可预约');
  }

  if (Number(attendeeCount) > room.capacity) {
    return fail(res, '参会人数超过会议室容量');
  }

  if (!isValidTimeText(startTime) || !isValidTimeText(endTime)) {
    return fail(res, '预约时间格式不正确');
  }

  if (isSameOrAfter(startTime, endTime)) {
    return fail(res, '开始时间必须早于结束时间');
  }

  if (toMinutes(startTime) < toMinutes(rule.start_hour) || toMinutes(endTime) > toMinutes(rule.end_hour)) {
    return fail(res, '预约时间不在可预约范围内');
  }

  if (toMinutes(endTime) - toMinutes(startTime) > rule.max_duration_minutes) {
    return fail(res, '预约时长超过系统限制');
  }

  const diffDays = dayDiff(reservationDate);
  if (diffDays < 0 || diffDays > rule.max_days_in_advance) {
    return fail(res, '预约日期不在允许范围内');
  }

  const lockedRule = overlapsSpecialLock(db, room, reservationDate, startTime, endTime);
  if (lockedRule) {
    return fail(res, lockedRule.reason || `${room.name} 在当前时段已被系统锁定，无法预约`);
  }

  const conflicts = db.reservations.filter(
    (item) =>
      item.room_id === roomId &&
      item.reservation_date === reservationDate &&
      item.status === 'booked' &&
      overlaps(item.start_time, item.end_time, startTime, endTime)
  );

  if (conflicts.length > 0) {
    return fail(res, '当前时间段已被预约，请重新选择');
  }

  const now = nowIso();
  const reservation = {
    id: genId('res'),
    room_id: roomId,
    user_id: bookingUserId,
    title,
    reservation_date: reservationDate,
    start_time: startTime,
    end_time: endTime,
    attendee_count: Number(attendeeCount),
    purpose: purpose || '',
    status: 'booked',
    created_at: now,
    updated_at: now,
  };

  db.reservations.push(reservation);
  db.notifications.unshift({
    id: genId('notice'),
    user_id: bookingUserId,
    reservation_id: reservation.id,
    type: 'reservation_success',
    title: '预约成功',
    content: `你已成功预约${room.name}，时间为 ${startTime}-${endTime}。`,
    is_read: false,
    created_at: now,
  });

  writeDb(db);
  return ok(res, enrichReservation(db, reservation), '预约成功');
});

app.post('/api/reservations/:id/cancel', (req, res) => {
  const db = readDb();
  const currentUser = requireUser(db, req, res);
  if (!currentUser) {
    return;
  }

  const userId = ensureSameUser(res, currentUser, req.body.userId, '无权取消其他用户的预约');
  if (!userId) {
    return;
  }

  const reservation = db.reservations.find((item) => item.id === req.params.id);

  if (!reservation) {
    return fail(res, '预约记录不存在', 404);
  }

  if (reservation.user_id !== userId) {
    return fail(res, '无权取消该预约', 403);
  }

  if (getReservationDisplayStatus(reservation) !== 'booked') {
    return fail(res, '当前预约状态不可取消');
  }

  reservation.status = 'cancelled';
  reservation.updated_at = nowIso();

  const room = db.meeting_rooms.find((item) => item.id === reservation.room_id);
  db.notifications.unshift({
    id: genId('notice'),
    user_id: userId,
    reservation_id: reservation.id,
    type: 'reservation_cancelled',
    title: '预约已取消',
    content: `你已取消${room ? room.name : '会议室'}的预约。`,
    is_read: false,
    created_at: nowIso(),
  });

  writeDb(db);
  return ok(res, enrichReservation(db, reservation), '取消成功');
});

app.get('/api/notifications', (req, res) => {
  const db = readDb();
  const currentUser = requireUser(db, req, res);
  if (!currentUser) {
    return;
  }

  const userId = ensureSameUser(res, currentUser, req.query.userId, '无权查看其他用户的通知');
  if (!userId) {
    return;
  }

  const notifications = db.notifications.filter((item) => item.user_id === userId);
  return ok(res, notifications);
});

app.get('/api/admin/rules', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  return ok(res, getRule(db));
});

app.get('/api/admin/special-rules', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const roomId = String(req.query.roomId || '').trim();
  const rules = (db.special_rules || [])
    .filter((item) => item.type === 'locked')
    .filter((item) => (roomId ? item.room_id === roomId : true))
    .map((item) => ({
      ...item,
      room: db.meeting_rooms.find((room) => room.id === item.room_id) || null,
    }))
    .sort((a, b) => a.room_id.localeCompare(b.room_id) || toMinutes(a.start_time) - toMinutes(b.start_time));

  return ok(res, rules);
});

app.post('/api/admin/special-rules', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const checked = validateSpecialRulePayload(db, req.body);
  if (!checked.ok) {
    return fail(res, checked.message);
  }

  const duplicate = (db.special_rules || []).find(
    (item) =>
      item.room_id === checked.value.room_id &&
      item.mode === checked.value.mode &&
      item.weekday === checked.value.weekday &&
      item.date === checked.value.date &&
      item.start_time === checked.value.start_time &&
      item.end_time === checked.value.end_time
  );

  if (duplicate) {
    return fail(res, '已存在相同会议室和时段的特殊锁定规则');
  }

  const now = nowIso();
  const rule = {
    id: genId('special'),
    ...checked.value,
    created_at: now,
    updated_at: now,
  };

  db.special_rules = db.special_rules || [];
  db.special_rules.push(rule);
  writeDb(db);
  return ok(res, rule, '特殊时段创建成功');
});

app.put('/api/admin/special-rules/:id', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const rule = (db.special_rules || []).find((item) => item.id === req.params.id);
  if (!rule) {
    return fail(res, '特殊时段规则不存在', 404);
  }

  const checked = validateSpecialRulePayload(db, req.body);
  if (!checked.ok) {
    return fail(res, checked.message);
  }

  const duplicate = (db.special_rules || []).find(
    (item) =>
      item.id !== rule.id &&
      item.room_id === checked.value.room_id &&
      item.mode === checked.value.mode &&
      item.weekday === checked.value.weekday &&
      item.date === checked.value.date &&
      item.start_time === checked.value.start_time &&
      item.end_time === checked.value.end_time
  );

  if (duplicate) {
    return fail(res, '已存在相同会议室和时段的特殊锁定规则');
  }

  Object.assign(rule, checked.value, { updated_at: nowIso() });
  writeDb(db);
  return ok(res, rule, '特殊时段更新成功');
});

app.delete('/api/admin/special-rules/:id', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const index = (db.special_rules || []).findIndex((item) => item.id === req.params.id);
  if (index === -1) {
    return fail(res, '特殊时段规则不存在', 404);
  }

  const removed = db.special_rules[index];
  db.special_rules.splice(index, 1);
  writeDb(db);
  return ok(res, removed, '特殊时段已删除');
});

app.put('/api/admin/rules', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const rule = getRule(db);
  const checked = validateRulePayload(req.body);

  if (!checked.ok) {
    return fail(res, checked.message);
  }

  Object.assign(rule, checked.value, { updated_at: nowIso() });
  writeDb(db);
  return ok(res, rule, '规则更新成功');
});

app.get('/api/admin/users', (req, res) => {
  const db = readDb();
  const currentUser = requireAdmin(db, req, res);
  if (!currentUser) {
    return;
  }

  const keyword = String(req.query.keyword || '').trim();
  const role = String(req.query.role || '').trim();

  const users = db.users
    .filter((item) => (role ? item.role === role : true))
    .filter((item) =>
      matchKeyword([item.id, item.name, item.department, item.phone, item.open_id, item.role], keyword)
    )
    .map((item) => ({
      id: item.id,
      name: item.name,
      department: item.department,
      phone: item.phone,
      role: item.role,
      role_source: item.role_source || 'default',
      open_id: item.open_id,
      created_at: item.created_at,
      updated_at: item.updated_at,
      can_edit: item.id !== currentUser.id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return ok(res, users);
});

app.put('/api/admin/users/:id/role', (req, res) => {
  const db = readDb();
  const currentUser = requireAdmin(db, req, res);
  if (!currentUser) {
    return;
  }

  const user = db.users.find((item) => item.id === req.params.id);
  if (!user) {
    return fail(res, '用户不存在', 404);
  }

  if (user.id === currentUser.id) {
    return fail(res, '不能修改当前登录管理员自己的角色');
  }

  const role = String(req.body.role || '').trim();
  if (!['user', 'admin'].includes(role)) {
    return fail(res, '角色类型不正确');
  }

  user.role = role;
  user.role_source = 'manual';
  user.updated_at = nowIso();
  writeDb(db);

  return ok(
    res,
    {
      id: user.id,
      name: user.name,
      role: user.role,
      role_source: user.role_source,
      department: user.department,
      phone: user.phone,
      open_id: user.open_id,
      updated_at: user.updated_at,
    },
    role === 'admin' ? '已设为管理员' : '已改为普通用户'
  );
});

app.get('/api/admin/rooms', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const floor = String(req.query.floor || '').trim();
  const status = String(req.query.status || '').trim();
  const keyword = String(req.query.keyword || '').trim();

  const rooms = db.meeting_rooms.filter((room) => {
    if (floor && room.floor !== floor) {
      return false;
    }

    if (status && room.status !== status) {
      return false;
    }

    return matchKeyword(
      [room.name, room.location, room.floor, room.description, room.remarks, room.status, room.equipment.join(' / ')],
      keyword
    );
  });

  return ok(res, rooms);
});

app.post('/api/admin/rooms', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const checked = validateRoomPayload(req.body);

  if (!checked.ok) {
    return fail(res, checked.message);
  }

  const duplicate = db.meeting_rooms.find(
    (item) => item.name === checked.value.name && item.location === checked.value.location
  );

  if (duplicate) {
    return fail(res, '该会议室已存在');
  }

  const now = nowIso();
  const room = {
    id: genId('room'),
    ...checked.value,
    created_at: now,
    updated_at: now,
  };

  db.meeting_rooms.push(room);
  writeDb(db);
  return ok(res, room, '会议室创建成功');
});

app.put('/api/admin/rooms/:id', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const room = db.meeting_rooms.find((item) => item.id === req.params.id);

  if (!room) {
    return fail(res, '会议室不存在', 404);
  }

  const checked = validateRoomPayload(req.body);
  if (!checked.ok) {
    return fail(res, checked.message);
  }

  const duplicate = db.meeting_rooms.find(
    (item) => item.id !== room.id && item.name === checked.value.name && item.location === checked.value.location
  );

  if (duplicate) {
    return fail(res, '已存在相同名称和位置的会议室');
  }

  Object.assign(room, checked.value, { updated_at: nowIso() });
  writeDb(db);
  return ok(res, room, '会议室更新成功');
});

app.delete('/api/admin/rooms/:id', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const roomIndex = db.meeting_rooms.findIndex((item) => item.id === req.params.id);

  if (roomIndex === -1) {
    return fail(res, '会议室不存在', 404);
  }

  const room = db.meeting_rooms[roomIndex];
  const hasActiveReservation = db.reservations.some(
    (item) => item.room_id === room.id && getReservationDisplayStatus(item) === 'booked'
  );

  if (hasActiveReservation) {
    return fail(res, '该会议室仍存在有效预约，无法删除');
  }

  db.meeting_rooms.splice(roomIndex, 1);
  writeDb(db);
  return ok(res, room, '会议室删除成功');
});

app.get('/api/admin/stats', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const checked = buildStatsRange(req.query);
  if (!checked.ok) {
    return fail(res, checked.message);
  }

  return ok(res, buildAdminStats(db, checked.value.startDate, checked.value.endDate));
});

app.get('/api/admin/reservations', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const date = String(req.query.date || '').trim();
  const roomId = String(req.query.roomId || '').trim();
  const status = String(req.query.status || '').trim();
  const keyword = String(req.query.keyword || '').trim();

  const list = sortReservations(
    db.reservations
      .filter((item) => (date ? item.reservation_date === date : true))
      .filter((item) => (roomId ? item.room_id === roomId : true))
      .map((item) => enrichReservation(db, item))
      .filter((item) => (status ? item.status === status : true))
      .filter((item) =>
        matchKeyword(
          [
            item.id,
            item.title,
            item.user ? item.user.name : '',
            item.room ? item.room.name : '',
            item.room ? item.room.location : '',
          ],
          keyword
        )
      )
  );

  return ok(res, list);
});

app.post('/api/admin/reservations/:id/cancel', (req, res) => {
  const db = readDb();
  if (!requireAdmin(db, req, res)) {
    return;
  }

  const reservation = db.reservations.find((item) => item.id === req.params.id);

  if (!reservation) {
    return fail(res, '预约记录不存在', 404);
  }

  if (getReservationDisplayStatus(reservation) !== 'booked') {
    return fail(res, '当前预约状态不可取消');
  }

  reservation.status = 'cancelled';
  reservation.updated_at = nowIso();

  const room = db.meeting_rooms.find((item) => item.id === reservation.room_id);
  db.notifications.unshift({
    id: genId('notice'),
    user_id: reservation.user_id,
    reservation_id: reservation.id,
    type: 'reservation_cancelled',
    title: '预约已取消',
    content: `管理员已取消你在${room ? room.name : '会议室'}的预约。`,
    is_read: false,
    created_at: nowIso(),
  });

  writeDb(db);
  return ok(res, enrichReservation(db, reservation), '管理员已取消该预约');
});

app.listen(port, () => {
  console.log(`Meeting reservation backend is running at http://localhost:${port}`);
});
