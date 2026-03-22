const { request } = require('../../utils/request');
const { notificationTypeText, formatDateTimeText } = require('../../utils/format');
const { requireLogin } = require('../../utils/auth');

Page({
  data: {
    notifications: [],
  },

  onShow() {
    if (!requireLogin({ message: '请先登录后查看通知' })) {
      this.setData({ notifications: [] });
      return;
    }

    this.loadNotifications();
  },

  async loadNotifications() {
    const currentUser = requireLogin({ message: '请先登录后查看通知', redirect: false });
    if (!currentUser) {
      return;
    }

    try {
      const notifications = await request({
        url: '/notifications',
        data: { userId: currentUser.id },
      });
      this.setData({
        notifications: notifications.map((item) => ({
          ...item,
          typeText: notificationTypeText(item.type),
          createdAtText: formatDateTimeText(item.created_at),
        })),
      });
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },
});
