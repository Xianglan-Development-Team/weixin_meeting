const { getCurrentUser, requireAdminPage } = require('../../utils/auth');

Page({
  data: {
    currentUserName: '',
    cards: [
      {
        title: '会议室管理',
        description: '查看会议室状态和基础信息',
        url: '/pages/admin-rooms/index',
      },
      {
        title: '预约管理',
        description: '查看全部预约记录和当前状态',
        url: '/pages/admin-reservations/index',
      },
      {
        title: '规则管理',
        description: '查看系统预约规则配置',
        url: '/pages/admin-rules/index',
      },
      {
        title: '用户管理',
        description: '查看用户并设置管理员账号',
        url: '/pages/admin-users/index',
      },
      {
        title: '使用率统计',
        description: '查看会议室使用率、高峰时段和热门排行',
        url: '/pages/admin-stats/index',
      },
    ],
  },

  onShow() {
    if (!requireAdminPage()) {
      return;
    }

    const currentUser = getCurrentUser();
    this.setData({
      currentUserName: currentUser ? currentUser.name : '系统管理员',
    });
  },

  goPage(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.url });
  },

  logout() {
    const app = getApp();
    if (app.clearCurrentUser) {
      app.clearCurrentUser();
    }

    wx.showToast({ title: '已退出登录', icon: 'success' });
    setTimeout(() => {
      wx.reLaunch({ url: '/pages/index/index' });
    }, 500);
  },
});
