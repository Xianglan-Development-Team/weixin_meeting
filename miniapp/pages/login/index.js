const { request } = require('../../utils/request');
const { getCurrentUser, isAdminUser } = require('../../utils/auth');

Page({
  data: {
    currentUserId: '',
    wechatLoginEnabled: false,
    adminBindingEnabled: false,
    tips: [],
    loading: false,
  },

  async onShow() {
    const app = getApp();
    const currentUser = getCurrentUser();
    const authConfig = await app.loadAuthConfig();

    this.setData({
      currentUserId: currentUser ? currentUser.id : '',
      wechatLoginEnabled: Boolean(authConfig && authConfig.wechatLoginEnabled),
      adminBindingEnabled: Boolean(authConfig && authConfig.adminBindingEnabled),
      tips: authConfig && Array.isArray(authConfig.tips) ? authConfig.tips : [],
    });
  },

  async loginByWechat() {
    if (this.data.loading) {
      return;
    }

    this.setData({ loading: true });

    try {
      const loginRes = await new Promise((resolve, reject) => {
        wx.login({
          success: resolve,
          fail: reject,
        });
      });

      if (!loginRes.code) {
        throw new Error('未获取到有效登录凭证，请稍后重试');
      }

      const payload = await request({
        url: '/auth/login',
        method: 'POST',
        skipAuth: true,
        data: {
          code: loginRes.code,
        },
      });

      const app = getApp();
      const user = payload && payload.user ? payload.user : null;
      if (!user || !app.setCurrentUserProfile) {
        throw new Error('登录返回数据不完整');
      }

      app.setCurrentUserProfile(user);
      wx.showToast({
        title: isAdminUser(user) ? '登录成功，已进入管理员身份' : '登录成功',
        icon: 'success',
      });

      setTimeout(() => {
        wx.reLaunch({ url: '/pages/index/index' });
      }, 400);
    } catch (error) {
      wx.showToast({ title: error.message || '登录失败，请稍后重试', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  logout() {
    const app = getApp();
    if (app.clearCurrentUser) {
      app.clearCurrentUser();
    }

    this.setData({ currentUserId: '' });
    wx.showToast({ title: '已退出登录', icon: 'success' });
  },

  goProfile() {
    if (!this.data.currentUserId) {
      return;
    }

    wx.navigateTo({ url: '/pages/profile/index' });
  },
});
