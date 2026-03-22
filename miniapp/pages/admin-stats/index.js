const { request } = require('../../utils/request');
const { requireAdminPage } = require('../../utils/auth');

function todayText() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function monthStartText() {
  const today = todayText();
  return `${today.slice(0, 7)}-01`;
}

Page({
  data: {
    loading: false,
    filters: {
      startDate: monthStartText(),
      endDate: todayText(),
    },
    stats: null,
  },

  onShow() {
    if (!requireAdminPage()) {
      return;
    }

    this.loadStats();
  },

  async loadStats() {
    this.setData({ loading: true });
    try {
      const stats = await request({
        url: '/admin/stats',
        data: this.data.filters,
      });

      this.setData({
        loading: false,
        stats,
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  onDateChange(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`filters.${key}`]: e.detail.value });
  },

  onSearch() {
    this.loadStats();
  },
});
