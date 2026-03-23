const { request } = require('../../utils/request');
const { roomStatusText, roomStatusClass } = require('../../utils/format');
const { getCurrentUser, isAdminUser, isLoggedIn } = require('../../utils/auth');

Page({
  data: {
    uiVersion: 'v3.1',
    today: '',
    availableCount: 0,
    rooms: [],
    todayReservations: [],
    reservationPreview: [],
    reservationOverflowCount: 0,
    statusCards: [],
    loading: true,
    currentUserName: '',
    currentUserRoleText: '',
    isAdmin: false,
    isLoggedIn: false,
  },

  onShow() {
    this.syncCurrentUser();
    this.loadData();
  },

  syncCurrentUser() {
    const currentUser = getCurrentUser();
    const isAdmin = isAdminUser(currentUser);
    const loggedIn = isLoggedIn();
    this.setData({
      currentUserName: currentUser ? currentUser.name : '未登录用户',
      currentUserRoleText: currentUser ? (isAdmin ? '管理员' : '普通用户') : '请先登录',
      isAdmin,
      isLoggedIn: loggedIn,
    });
  },

  async loadData() {
    this.setData({ loading: true });
    try {
      const data = await request({ url: '/dashboard' });
      const rooms = data.rooms.map((item) => ({
        ...item,
        statusText: roomStatusText(item.status),
        statusClass: roomStatusClass(item.status),
        specialLockText: item.has_special_lock ? `特殊时段 ${item.special_locks.length} 条` : '常规开放',
        quickMeta: item.has_special_lock ? '今日有特殊规则' : '可直接查看详情',
      }));
      const statusCards = this.buildStatusCards(rooms);
      const todayReservations = data.todayReservations.map((item) => ({
        ...item,
        roomName: item.room ? item.room.name : '未知会议室',
        userName: item.user ? item.user.name : '未知用户',
      }));

      this.setData({
        today: data.today,
        availableCount: data.availableCount,
        rooms,
        todayReservations,
        reservationPreview: todayReservations.slice(0, 3),
        reservationOverflowCount: Math.max(todayReservations.length - 3, 0),
        statusCards,
        loading: false,
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  buildStatusCards(rooms) {
    const total = rooms.length;
    const countByStatus = (status) => rooms.filter((item) => item.status === status).length;

    return [
      {
        key: 'available',
        label: '空闲',
        value: countByStatus('available'),
        accent: 'status-strip__item--ok',
      },
      {
        key: 'in_use',
        label: '使用中',
        value: countByStatus('in_use'),
        accent: 'status-strip__item--busy',
      },
      {
        key: 'reserved',
        label: '已预约',
        value: countByStatus('reserved'),
        accent: 'status-strip__item--warn',
      },
      {
        key: 'locked',
        label: '锁定',
        value: total - countByStatus('available') - countByStatus('in_use') - countByStatus('reserved'),
        accent: 'status-strip__item--lock',
      },
    ];
  },

  goRooms() {
    wx.navigateTo({ url: '/pages/rooms/index' });
  },

  goCalendar() {
    wx.navigateTo({ url: `/pages/calendar/index?date=${this.data.today}` });
  },

  goMyReservations() {
    if (!this.data.isLoggedIn) {
      wx.navigateTo({ url: '/pages/login/index' });
      return;
    }
    wx.navigateTo({ url: '/pages/my-reservations/index' });
  },

  goNotifications() {
    if (!this.data.isLoggedIn) {
      wx.navigateTo({ url: '/pages/login/index' });
      return;
    }
    wx.navigateTo({ url: '/pages/notifications/index' });
  },

  goAdmin() {
    if (!this.data.isAdmin) {
      wx.showToast({ title: this.data.isLoggedIn ? '当前登录账号无管理权限' : '请先登录管理员账号', icon: 'none' });
      return;
    }

    wx.navigateTo({ url: '/pages/admin/index' });
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/index' });
  },

  goProfile() {
    if (!this.data.isLoggedIn) {
      wx.navigateTo({ url: '/pages/login/index' });
      return;
    }

    wx.navigateTo({ url: '/pages/profile/index' });
  },

  logout() {
    const app = getApp();
    if (app.clearCurrentUser) {
      app.clearCurrentUser();
    }

    this.syncCurrentUser();
    wx.showToast({ title: '已退出登录', icon: 'success' });
    this.loadData();
  },

  goRoomDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/room-detail/index?id=${id}&date=${this.data.today}` });
  },
});
