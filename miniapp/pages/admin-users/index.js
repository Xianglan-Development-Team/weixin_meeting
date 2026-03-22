const { request } = require('../../utils/request');
const { requireAdminPage } = require('../../utils/auth');

Page({
  data: {
    users: [],
    loading: false,
    savingId: '',
    keyword: '',
    role: '',
    roleOptions: [
      { label: '全部角色', value: '' },
      { label: '管理员', value: 'admin' },
      { label: '普通用户', value: 'user' },
    ],
    roleIndex: 0,
  },

  onShow() {
    if (!requireAdminPage()) {
      return;
    }

    this.loadUsers();
  },

  async loadUsers() {
    this.setData({ loading: true });
    try {
      const users = await request({
        url: '/admin/users',
        data: {
          keyword: this.data.keyword,
          role: this.data.role,
        },
      });

      this.setData({
        loading: false,
        users: users.map((item) => ({
          ...item,
          roleText: item.role === 'admin' ? '管理员' : '普通用户',
        })),
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onRoleChange(e) {
    const roleIndex = Number(e.detail.value);
    const option = this.data.roleOptions[roleIndex] || this.data.roleOptions[0];
    this.setData({ roleIndex, role: option.value }, () => this.loadUsers());
  },

  onSearch() {
    this.loadUsers();
  },

  async updateRole(e) {
    const id = e.currentTarget.dataset.id;
    const role = e.currentTarget.dataset.role;
    const name = e.currentTarget.dataset.name || '该用户';
    if (!id || !role || this.data.savingId) {
      return;
    }

    const actionText = role === 'admin' ? '设为管理员' : '改为普通用户';
    const tipText =
      role === 'admin'
        ? `确认将 ${name} 设为管理员吗？设置后该账号可进入管理端并操作会议室、预约、规则和用户管理功能。`
        : `确认将 ${name} 改为普通用户吗？修改后该账号将立即失去管理端权限。`;

    const confirmRes = await wx.showModal({
      title: `确认${actionText}`,
      content: tipText,
      confirmText: '确认',
      cancelText: '取消',
    });

    if (!confirmRes.confirm) {
      return;
    }

    this.setData({ savingId: id });
    try {
      await request({
        url: `/admin/users/${id}/role`,
        method: 'PUT',
        data: { role },
      });

      wx.showToast({ title: role === 'admin' ? '已设为管理员' : '已改为普通用户', icon: 'success' });
      this.setData({ savingId: '' });
      this.loadUsers();
    } catch (error) {
      this.setData({ savingId: '' });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },
});
