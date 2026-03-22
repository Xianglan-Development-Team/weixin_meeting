function request(options) {
  return new Promise((resolve, reject) => {
    const app = getApp();
    const currentUser = app.getCurrentUser ? app.getCurrentUser() : app.globalData.currentUser;

    wx.request({
      url: app.globalData.baseUrl + options.url,
      method: options.method || 'GET',
      data: options.data || {},
      header: {
        ...(options.header || {}),
        'x-user-id': options.skipAuth ? '' : currentUser ? currentUser.id : '',
      },
      success(res) {
        const payload = res.data;
        if (payload && payload.success) {
          resolve(payload.data);
          return;
        }
        reject(new Error((payload && payload.message) || '请求失败'));
      },
      fail(err) {
        reject(err);
      },
    });
  });
}

module.exports = {
  request,
};
