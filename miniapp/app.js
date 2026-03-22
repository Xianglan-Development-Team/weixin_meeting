const { request } = require('./utils/request');

function cloneUser(user) {
  return user ? { ...user } : null;
}

App({
  onLaunch() {
    const storedUser = wx.getStorageSync('currentUserProfile');
    const storedUserId = wx.getStorageSync('currentUserId');

    if (storedUser && storedUser.id) {
      this.setCurrentUserProfile(storedUser);
      return;
    }

    if (storedUserId) {
      this.setCurrentUser(storedUserId);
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

  setCurrentUser(userId) {
    const currentUser = this.globalData.currentUser;
    if (currentUser && currentUser.id === userId) {
      return this.getCurrentUser();
    }

    this.clearCurrentUser();
    return null;
  },

  clearCurrentUser() {
    this.globalData.currentUser = null;
    wx.removeStorageSync('currentUserId');
    wx.removeStorageSync('currentUserProfile');
    return null;
  },
});
