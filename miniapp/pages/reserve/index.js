const { request } = require('../../utils/request');
const { requireLogin } = require('../../utils/auth');

Page({
  data: {
    roomId: '',
    room: null,
    form: {
      title: '',
      reservationDate: '',
      startTime: '09:00',
      endTime: '10:00',
      attendeeCount: '4',
      purpose: '',
    },
    saving: false,
  },

  onLoad(options) {
    const now = new Date();
    const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    this.setData({
      roomId: options.roomId,
      'form.reservationDate': options.date || localDate,
    });
  },

  onShow() {
    this.loadRoom();
  },

  async loadRoom() {
    try {
      const room = await request({ url: `/rooms/${this.data.roomId}`, data: { date: this.data.form.reservationDate } });
      this.setData({
        room: {
          ...room,
          specialLockText: (room.special_locks || []).map((lock) => `${lock.start_time}-${lock.end_time} ${lock.title}`).join(' / '),
        },
      });
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  updateField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`form.${key}`]: e.detail.value }, () => {
      if (key === 'reservationDate') {
        this.loadRoom();
      }
    });
  },

  async submitReservation() {
    if (this.data.saving) {
      return;
    }

    const app = getApp();
    const currentUser = requireLogin({ message: '请先登录后再提交预约' });
    if (!currentUser) {
      return;
    }

    this.setData({ saving: true });
    try {
      if (!this.data.form.title.trim()) {
        throw new Error('请输入会议主题');
      }

      if (!this.data.form.attendeeCount || Number(this.data.form.attendeeCount) <= 0) {
        throw new Error('请输入正确的参会人数');
      }

      if (this.data.room && Number(this.data.form.attendeeCount) > this.data.room.capacity) {
        throw new Error('参会人数超过当前会议室容量');
      }

      await request({
        url: '/reservations',
        method: 'POST',
        data: {
          roomId: this.data.roomId,
          userId: currentUser.id,
          ...this.data.form,
        },
      });

      wx.showToast({ title: '预约成功', icon: 'success' });
      setTimeout(() => {
        wx.redirectTo({ url: '/pages/my-reservations/index' });
      }, 500);
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
      this.setData({ saving: false });
    }
  },
});
