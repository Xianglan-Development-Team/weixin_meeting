const { request } = require('../../utils/request');
const { roomStatusText, roomStatusClass, reservationStatusText } = require('../../utils/format');
const { requireLogin } = require('../../utils/auth');

Page({
  data: {
    room: null,
    date: '',
  },

  onLoad(options) {
    const now = new Date();
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    this.setData({ date: options.date || localDate, roomId: options.id });
  },

  onShow() {
    this.loadDetail();
  },

  async loadDetail() {
    try {
      const room = await request({ url: `/rooms/${this.data.roomId}`, data: { date: this.data.date } });
      const canReserve = room.status === 'available' && room.display_status === 'available';
      this.setData({
        room: {
          ...room,
          equipmentText: room.equipment.join(' / '),
          statusText: roomStatusText(room.display_status),
          statusClass: roomStatusClass(room.display_status),
          canReserve,
          specialLockText: (room.special_locks || []).map((lock) => `${lock.start_time}-${lock.end_time} ${lock.title}`).join(' / '),
          reservations: room.reservations.map((item) => ({
            ...item,
            statusText: reservationStatusText(item.status),
          })),
        },
      });
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  onDateChange(e) {
    this.setData({ date: e.detail.value }, () => this.loadDetail());
  },

  goReserve() {
    if (!requireLogin({ message: '请先登录后再预约会议室' })) {
      return;
    }

    if (!this.data.room || !this.data.room.canReserve) {
      wx.showToast({ title: '当前会议室不可预约', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: `/pages/reserve/index?roomId=${this.data.roomId}&date=${this.data.date}` });
  },

  goCalendar() {
    wx.navigateTo({ url: `/pages/calendar/index?date=${this.data.date}&roomId=${this.data.roomId}` });
  },
});
