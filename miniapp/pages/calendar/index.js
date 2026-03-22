const { request } = require('../../utils/request');
const { roomStatusText, roomStatusClass } = require('../../utils/format');

function todayText() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

Page({
  data: {
    date: todayText(),
    view: 'week',
    viewTabs: [
      { label: '周视图', value: 'week' },
      { label: '月视图', value: 'month' },
    ],
    roomOptions: [{ label: '全部会议室', value: '' }],
    roomPickerIndex: 0,
    roomId: '',
    days: [],
    loading: false,
  },

  onLoad(options) {
    this.setData({
      date: options.date || todayText(),
      roomId: options.roomId || '',
    });
  },

  onShow() {
    this.loadCalendar();
  },

  async loadCalendar() {
    this.setData({ loading: true });

    try {
      const data = await request({
        url: '/calendar',
        data: {
          view: this.data.view,
          date: this.data.date,
          roomId: this.data.roomId,
        },
      });

      const currentRoomId = data.roomId || this.data.roomId;
      const roomOptions = [{ label: '全部会议室', value: '' }].concat(
        (data.roomOptions || []).map((item) => ({
          label: item.name,
          value: item.id,
        }))
      );

      const roomPickerIndex = Math.max(
        roomOptions.findIndex((item) => item.value === currentRoomId),
        0
      );

      this.setData({
        loading: false,
        roomOptions,
        roomPickerIndex,
        roomId: currentRoomId,
        days: (data.days || []).map((day) => ({
          ...day,
          rooms: (day.rooms || []).map((room) => ({
            ...room,
            statusText: roomStatusText(room.display_status),
            statusClass: roomStatusClass(room.display_status),
            reservationSummary: (room.reservations || [])
              .map((item) => `${item.start_time}-${item.end_time} ${item.title}`)
              .join(' / '),
            specialLockText: (room.special_locks || [])
              .map((item) => `${item.start_time}-${item.end_time} ${item.title}`)
              .join(' / '),
          })),
        })),
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  onDateChange(e) {
    this.setData({ date: e.detail.value }, () => this.loadCalendar());
  },

  switchView(e) {
    const view = e.currentTarget.dataset.view;
    if (view === this.data.view) {
      return;
    }

    this.setData({ view }, () => this.loadCalendar());
  },

  onRoomChange(e) {
    const roomPickerIndex = Number(e.detail.value);
    const option = this.data.roomOptions[roomPickerIndex] || this.data.roomOptions[0];

    this.setData(
      {
        roomPickerIndex,
        roomId: option.value,
      },
      () => this.loadCalendar()
    );
  },

  goRoomDetail(e) {
    const roomId = e.currentTarget.dataset.roomId;
    const date = e.currentTarget.dataset.date;
    wx.navigateTo({ url: `/pages/room-detail/index?id=${roomId}&date=${date}` });
  },
});
