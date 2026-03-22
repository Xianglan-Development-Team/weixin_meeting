const { request } = require('../../utils/request');
const { requireLogin, getCurrentUser, isAdminUser } = require('../../utils/auth');

Page({
  data: {
    loading: false,
    saving: false,
    form: {
      name: '',
      department: '',
      phone: '',
    },
    openIdMask: '',
    roleText: '',
  },

  onShow() {
    const user = requireLogin();
    if (!user) {
      return;
    }

    this.syncRoleText(user);
    this.loadProfile();
  },

  syncRoleText(user) {
    const currentUser = user || getCurrentUser();
    this.setData({
      roleText: currentUser ? (isAdminUser(currentUser) ? '管理员' : '普通用户') : '',
    });
  },

  async loadProfile() {
    this.setData({ loading: true });
    try {
      const profile = await request({ url: '/users/me' });
      const app = getApp();
      if (app.setCurrentUserProfile) {
        app.setCurrentUserProfile(profile);
      }

      this.syncRoleText(profile);
      this.setData({
        loading: false,
        form: {
          name: profile.name || '',
          department: profile.department || '',
          phone: profile.phone || '',
        },
        openIdMask: profile.openIdMask || '',
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  updateField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({
      [`form.${key}`]: e.detail.value,
    });
  },

  validateForm() {
    const name = String(this.data.form.name || '').trim();
    const phone = String(this.data.form.phone || '').trim();

    if (!name) {
      return '姓名不能为空';
    }

    if (phone && !/^1\d{10}$/.test(phone)) {
      return '手机号格式不正确';
    }

    return '';
  },

  async submit() {
    if (this.data.saving) {
      return;
    }

    const errorMessage = this.validateForm();
    if (errorMessage) {
      wx.showToast({ title: errorMessage, icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    try {
      const profile = await request({
        url: '/users/me',
        method: 'PUT',
        data: {
          name: String(this.data.form.name || '').trim(),
          department: String(this.data.form.department || '').trim(),
          phone: String(this.data.form.phone || '').trim(),
        },
      });

      const app = getApp();
      if (app.setCurrentUserProfile) {
        app.setCurrentUserProfile(profile);
      }

      this.syncRoleText(profile);
      this.setData({
        saving: false,
        form: {
          name: profile.name || '',
          department: profile.department || '',
          phone: profile.phone || '',
        },
        openIdMask: profile.openIdMask || '',
      });
      wx.showToast({ title: '资料已保存', icon: 'success' });
    } catch (error) {
      this.setData({ saving: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },
});
