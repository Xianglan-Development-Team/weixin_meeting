const { request } = require('../../utils/request');
const { roomStatusText, roomStatusClass } = require('../../utils/format');
const { getCurrentUser, isAdminUser, isLoggedIn } = require('../../utils/auth');

Page({
  data: {
    today: '',
    availableCount: 0,
    rooms: [],
    todayReservations: [],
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
      this.setData({
        today: data.today,
        availableCount: data.availableCount,
        rooms: data.rooms.map((item) => ({
          ...item,
          statusText: roomStatusText(item.status),
          statusClass: roomStatusClass(item.status),
        })),
        todayReservations: data.todayReservations.map((item) => ({
          ...item,
          roomName: item.room ? item.room.name : '未知会议室',
          userName: item.user ? item.user.name : '未知用户',
        })),
        loading: false,
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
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
