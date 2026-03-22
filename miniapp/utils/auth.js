function getCurrentUser() {
  const app = getApp();
  if (app.getCurrentUser) {
    return app.getCurrentUser();
  }

  return app.globalData.currentUser || null;
}

function isAdminUser(user) {
  return Boolean(user && user.role === 'admin');
}

function isLoggedIn() {
  return Boolean(getCurrentUser());
}

let redirectingToHome = false;

function requireAdminPage() {
  const user = getCurrentUser();
  if (isAdminUser(user)) {
    redirectingToHome = false;
    return true;
  }

  if (redirectingToHome) {
    return false;
  }

  redirectingToHome = true;
  wx.showToast({ title: '当前身份无管理权限', icon: 'none' });
  setTimeout(() => {
    redirectingToHome = false;
    wx.reLaunch({ url: '/pages/index/index' });
  }, 700);
  return false;
}

function requireLogin(options = {}) {
  const user = getCurrentUser();
  if (user) {
    return user;
  }

  const message = options.message || '请先登录后再操作';
  wx.showToast({ title: message, icon: 'none' });

  if (options.redirect !== false) {
    setTimeout(() => {
      wx.navigateTo({ url: '/pages/login/index' });
    }, 500);
  }

  return null;
}

module.exports = {
  getCurrentUser,
  isAdminUser,
  isLoggedIn,
  requireAdminPage,
  requireLogin,
};
