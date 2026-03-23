const { request } = require('./utils/request');

function cloneUser(user) {
  return user ? { ...user } : null;
}

App({
  onLaunch() {
    const storedUser = wx.getStorageSync('currentUserProfile');

    if (storedUser && storedUser.id) {
      this.setCurrentUserProfile(storedUser);
    } else {
      this.clearCurrentUser();
    }
  },

  globalData: {
    baseUrl: 'http://127.0.0.1:3001/api',
    currentUser: null,
    authConfig: {
      wechatLoginEnabled: false,
    },
  },

  async loadAuthConfig() {
    try {
      const authConfig = await request({ url: '/auth/config', skipAuth: true });
      this.globalData.authConfig = authConfig;
      return authConfig;
    } catch (error) {
      return this.globalData.authConfig;
    }
  },

  getCurrentUser() {
    return cloneUser(this.globalData.currentUser);
  },

  setCurrentUserProfile(user) {
    if (!user || !user.id) {
      this.clearCurrentUser();
      return null;
    }

    const nextUser = cloneUser(user);
    this.globalData.currentUser = nextUser;
    wx.setStorageSync('currentUserId', nextUser.id);
    wx.setStorageSync('currentUserProfile', nextUser);
    return this.getCurrentUser();
  },

  clearCurrentUser() {
    this.globalData.currentUser = null;
    wx.removeStorageSync('currentUserId');
    wx.removeStorageSync('currentUserProfile');
    return null;
  },
});
