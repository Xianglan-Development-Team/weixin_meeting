const { request } = require('../../utils/request');
const { formatDateTimeText } = require('../../utils/format');
const { requireAdminPage } = require('../../utils/auth');

function todayText() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDaysText(baseDateText, days) {
  const date = new Date(`${baseDateText}T00:00:00`);
  date.setDate(date.getDate() + days);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidTimeText(value) {
  if (!/^\d{2}:\d{2}$/.test(String(value || ''))) {
    return false;
  }

  const [hourText, minuteText] = String(value).split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  return Number.isInteger(hour) && Number.isInteger(minute) && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function toMinutes(value) {
  const [hourText, minuteText] = String(value).split(':');
  return Number(hourText) * 60 + Number(minuteText);
}

function buildFormFromRule(rule) {
  return {
    startHour: rule.start_hour,
    endHour: rule.end_hour,
    maxDaysInAdvance: String(rule.max_days_in_advance),
    maxDurationMinutes: String(rule.max_duration_minutes),
  };
}

function formatDurationText(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) {
    return '未设置';
  }

  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;

  if (hour > 0 && minute > 0) {
    return `${minutes} 分钟（约 ${hour} 小时 ${minute} 分钟）`;
  }

  if (hour > 0) {
    return `${minutes} 分钟（约 ${hour} 小时）`;
  }

  return `${minutes} 分钟`;
}

function buildGuideItems(form) {
  const today = todayText();
  const maxDaysInAdvance = Number(form.maxDaysInAdvance);
  const maxDurationMinutes = Number(form.maxDurationMinutes);
  const latestDate = Number.isInteger(maxDaysInAdvance) && maxDaysInAdvance >= 0 ? addDaysText(today, maxDaysInAdvance) : '--';
  const openWindowText =
    isValidTimeText(form.startHour) && isValidTimeText(form.endHour)
      ? `${form.startHour} - ${form.endHour}`
      : '请填写有效开放时间';

  return [
    {
      key: 'window',
      text: `用户提交预约时，开始和结束时间都必须落在 ${openWindowText} 之间。`,
    },
    {
      key: 'days',
      text:
        Number.isInteger(maxDaysInAdvance) && maxDaysInAdvance >= 0
          ? `以今天 ${today} 为例，当前最远可预约到 ${latestDate}。`
          : '请填写大于等于 0 的提前预约天数。',
    },
    {
      key: 'duration',
      text:
        Number.isInteger(maxDurationMinutes) && maxDurationMinutes > 0
          ? `单次预约最长 ${formatDurationText(maxDurationMinutes)}。`
          : '请填写大于 0 的单次最长时长。',
    },
    {
      key: 'continuous',
      text: '系统当前按需求固定支持背靠背预约：首尾相接的预约允许提交，但仍不能与已有预约时间重叠。',
    },
    {
      key: 'effective',
      text: '规则保存后会立即作用于后续新建预约，不会自动修改已经存在的预约记录。',
    },
  ];
}

function buildBoundaryItems(form) {
  const maxDaysInAdvance = Number(form.maxDaysInAdvance);
  const maxDurationMinutes = Number(form.maxDurationMinutes);
  const openTimeValid = isValidTimeText(form.startHour) && isValidTimeText(form.endHour);

  return [
    {
      key: 'format',
      text: '开放时间必须使用 24 小时制 HH:mm，例如 08:00、20:00。',
    },
    {
      key: 'time-order',
      text:
        openTimeValid && toMinutes(form.startHour) < toMinutes(form.endHour)
          ? '若开始时间晚于或等于结束时间，规则无法保存。'
          : '开始时间必须早于结束时间，否则规则无法保存。',
    },
    {
      key: 'days',
      text:
        Number.isInteger(maxDaysInAdvance) && maxDaysInAdvance >= 0
          ? maxDaysInAdvance === 0
            ? '当提前预约天数为 0 时，用户只能预约当天。'
            : `超过 ${maxDaysInAdvance} 天之外的日期，将在预约提交时被系统拦截。`
          : '提前预约天数需填写为 0 或正整数。',
    },
    {
      key: 'duration',
      text:
        Number.isInteger(maxDurationMinutes) && maxDurationMinutes > 0
          ? `若单次预约超过 ${maxDurationMinutes} 分钟，预约提交时会被后端直接拦截。`
          : '单次最长时长需填写为正整数分钟。',
    },
    {
      key: 'continuous',
      text: '例如已有 10:00-11:00，再预约 11:00-12:00 允许提交；但 10:30-11:30 仍会被系统拦截。',
    },
  ];
}

Page({
  data: {
    rule: null,
    loading: false,
    form: {
      startHour: '',
      endHour: '',
      maxDaysInAdvance: '',
      maxDurationMinutes: '',
    },
    updatedAtText: '',
    guideItems: [],
    boundaryItems: [],
    saving: false,
  },

  onShow() {
    if (!requireAdminPage()) {
      return;
    }

    this.loadRule();
  },

  buildDerivedState(rule, form) {
    return {
      rule,
      form,
      updatedAtText: rule ? formatDateTimeText(rule.updated_at) : '',
      guideItems: buildGuideItems(form),
      boundaryItems: buildBoundaryItems(form),
    };
  },

  async loadRule() {
    this.setData({ loading: true });

    try {
      const rule = await request({ url: '/admin/rules' });
      this.setData({
        loading: false,
        ...this.buildDerivedState(rule, buildFormFromRule(rule)),
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  updateField(e) {
    const key = e.currentTarget.dataset.key;
    const form = {
      ...this.data.form,
      [key]: e.detail.value,
    };

    this.setData({
      form,
      guideItems: buildGuideItems(form),
      boundaryItems: buildBoundaryItems(form),
    });
  },

  resetForm() {
    if (!this.data.rule || this.data.saving || this.data.loading) {
      return;
    }

    const form = buildFormFromRule(this.data.rule);
    this.setData({
      form,
      guideItems: buildGuideItems(form),
      boundaryItems: buildBoundaryItems(form),
    });
  },

  validateForm() {
    const { form } = this.data;
    const maxDaysInAdvance = Number(form.maxDaysInAdvance);
    const maxDurationMinutes = Number(form.maxDurationMinutes);

    if (!isValidTimeText(form.startHour) || !isValidTimeText(form.endHour)) {
      return '开放时间需使用 HH:mm 格式';
    }

    if (toMinutes(form.startHour) >= toMinutes(form.endHour)) {
      return '开放开始时间必须早于结束时间';
    }

    if (!Number.isInteger(maxDaysInAdvance) || maxDaysInAdvance < 0) {
      return '提前预约天数必须为 0 或正整数';
    }

    if (!Number.isInteger(maxDurationMinutes) || maxDurationMinutes <= 0) {
      return '单次最长时长必须为正整数分钟';
    }

    return '';
  },

  async submitRule() {
    if (this.data.saving || this.data.loading) {
      return;
    }

    const message = this.validateForm();
    if (message) {
      wx.showToast({ title: message, icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    try {
      const payload = {
        ...this.data.form,
        maxDaysInAdvance: Number(this.data.form.maxDaysInAdvance),
        maxDurationMinutes: Number(this.data.form.maxDurationMinutes),
      };

      const rule = await request({
        url: '/admin/rules',
        method: 'PUT',
        data: payload,
      });

      this.setData({
        saving: false,
        ...this.buildDerivedState(rule, buildFormFromRule(rule)),
      });
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (error) {
      this.setData({ saving: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },
});
