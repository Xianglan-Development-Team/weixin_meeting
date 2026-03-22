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
    rooms: [],
    keyword: '',
    attendeeCount: '',
    status: '',
    statusOptions: [
      { label: '全部状态', value: '' },
      { label: '空闲', value: 'available' },
      { label: '使用中', value: 'in_use' },
      { label: '已预约', value: 'reserved' },
      { label: '已锁定', value: 'locked' },
    ],
    statusIndex: 0,
    loading: false,
  },

  onShow() {
    this.loadRooms();
  },

  async loadRooms() {
    this.setData({ loading: true });
    try {
      const rooms = await request({
        url: '/rooms',
        data: {
          date: this.data.date,
          keyword: this.data.keyword,
          capacity: this.data.attendeeCount,
          status: this.data.status,
        },
      });

      this.setData({
        rooms: rooms.map((item) => ({
          ...item,
          statusText: roomStatusText(item.display_status),
          statusClass: roomStatusClass(item.display_status),
          equipmentText: item.equipment.join(' / '),
          specialLockText: (item.special_locks || []).map((lock) => `${lock.start_time}-${lock.end_time} ${lock.title}`).join(' / '),
        })),
        loading: false,
      });
    } catch (error) {
      this.setData({ loading: false });
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  onDateChange(e) {
    this.setData({ date: e.detail.value }, () => this.loadRooms());
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onAttendeeCountInput(e) {
    this.setData({ attendeeCount: e.detail.value });
  },

  onStatusChange(e) {
    const statusIndex = Number(e.detail.value);
    const option = this.data.statusOptions[statusIndex] || this.data.statusOptions[0];
    this.setData({
      statusIndex,
      status: option.value,
    });
  },

  onSearch() {
    this.loadRooms();
  },

  onReset() {
    this.setData(
      {
        keyword: '',
        attendeeCount: '',
        status: '',
        statusIndex: 0,
      },
      () => this.loadRooms()
    );
  },

  goCalendar() {
    wx.navigateTo({ url: `/pages/calendar/index?date=${this.data.date}` });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    const date = this.data.date;
    wx.navigateTo({ url: `/pages/room-detail/index?id=${id}&date=${date}` });
  },
});
