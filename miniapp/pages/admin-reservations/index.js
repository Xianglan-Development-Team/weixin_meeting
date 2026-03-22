const { request } = require('../../utils/request');
const { reservationStatusText } = require('../../utils/format');
const { requireAdminPage } = require('../../utils/auth');

function todayText() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const STATUS_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '已预约', value: 'booked' },
  { label: '进行中', value: 'in_progress' },
  { label: '已取消', value: 'cancelled' },
  { label: '已完成', value: 'completed' },
];

Page({
  data: {
    reservations: [],
    loading: false,
    cancelingId: '',
    filters: {
      date: '',
      roomId: '',
      status: '',
      keyword: '',
    },
    datePickerValue: todayText(),
    roomOptions: [{ label: '全部会议室', value: '' }],
    roomPickerIndex: 0,
    statusOptions: STATUS_OPTIONS,
    statusPickerIndex: 0,
  },

  onShow() {
    if (!requireAdminPage()) {
      return;
    }

    this.loadPageData();
  },

  createLoadToken() {
    this.loadToken = (this.loadToken || 0) + 1;
    return this.loadToken;
  },

  isActiveLoadToken(token) {
    return token === this.loadToken;
  },

  async loadPageData() {
    const token = this.createLoadToken();
    this.setData({ loading: true });

    try {
      const [rooms, reservations] = await Promise.all([
        request({ url: '/admin/rooms' }),
        request({
          url: '/admin/reservations',
          data: this.buildQuery(),
        }),
      ]);

      if (!this.isActiveLoadToken(token)) {
        return;
      }

      const roomOptions = [{ label: '全部会议室', value: '' }].concat(
        rooms.map((item) => ({
          label: item.name,
          value: item.id,
        }))
      );

      this.setData({
        roomOptions,
        roomPickerIndex: this.findOptionIndex(roomOptions, this.data.filters.roomId),
        reservations: this.formatReservations(reservations),
      });
    } catch (error) {
      if (this.isActiveLoadToken(token)) {
        wx.showToast({ title: error.message, icon: 'none' });
      }
    } finally {
      if (this.isActiveLoadToken(token)) {
        this.setData({ loading: false });
      }
    }
  },

  async loadReservations() {
    const token = this.createLoadToken();
    this.setData({ loading: true });

    try {
      const reservations = await request({
        url: '/admin/reservations',
        data: this.buildQuery(),
      });

      if (!this.isActiveLoadToken(token)) {
        return;
      }

      this.setData({
        reservations: this.formatReservations(reservations),
      });
    } catch (error) {
      if (this.isActiveLoadToken(token)) {
        wx.showToast({ title: error.message, icon: 'none' });
      }
    } finally {
      if (this.isActiveLoadToken(token)) {
        this.setData({ loading: false });
      }
    }
  },

  buildQuery() {
    const { filters } = this.data;
    const query = {};

    if (filters.date) {
      query.date = filters.date;
    }

    if (filters.roomId) {
      query.roomId = filters.roomId;
    }

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.keyword.trim()) {
      query.keyword = filters.keyword.trim();
    }

    return query;
  },

  formatReservations(reservations) {
    return reservations.map((item) => ({
      ...item,
      statusText: reservationStatusText(item.status),
      roomName: item.room ? item.room.name : '未知会议室',
      userName: item.user ? item.user.name : '未知用户',
    }));
  },

  findOptionIndex(options, value) {
    const index = options.findIndex((item) => item.value === value);
    return index === -1 ? 0 : index;
  },

  onDateChange(e) {
    const value = e.detail.value;
    this.setData(
      {
        'filters.date': value,
        datePickerValue: value,
      },
      () => this.loadReservations()
    );
  },

  onRoomChange(e) {
    const roomPickerIndex = Number(e.detail.value);
    const option = this.data.roomOptions[roomPickerIndex] || this.data.roomOptions[0];

    this.setData(
      {
        roomPickerIndex,
        'filters.roomId': option.value,
      },
      () => this.loadReservations()
    );
  },

  onStatusChange(e) {
    const statusPickerIndex = Number(e.detail.value);
    const option = this.data.statusOptions[statusPickerIndex] || this.data.statusOptions[0];

    this.setData(
      {
        statusPickerIndex,
        'filters.status': option.value,
      },
      () => this.loadReservations()
    );
  },

  onKeywordInput(e) {
    this.setData({ 'filters.keyword': e.detail.value });
  },

  onSearch() {
    if (this.data.loading || this.data.cancelingId) {
      return;
    }

    this.loadReservations();
  },

  onReset() {
    if (this.data.loading || this.data.cancelingId) {
      return;
    }

    this.setData(
      {
        filters: {
          date: '',
          roomId: '',
          status: '',
          keyword: '',
        },
        datePickerValue: todayText(),
        roomPickerIndex: 0,
        statusPickerIndex: 0,
      },
      () => this.loadReservations()
    );
  },

  cancelReservation(e) {
    if (this.data.loading || this.data.cancelingId) {
      return;
    }

    const id = e.currentTarget.dataset.id;

    wx.showModal({
      title: '管理员取消预约',
      content: '确认取消这条预约记录吗？',
      success: async (result) => {
        if (!result.confirm) {
          return;
        }

        try {
          this.setData({ cancelingId: id });
          await request({
            url: `/admin/reservations/${id}/cancel`,
            method: 'POST',
          });
          wx.showToast({ title: '已取消', icon: 'success' });
          await this.loadReservations();
        } catch (error) {
          wx.showToast({ title: error.message, icon: 'none' });
        } finally {
          this.setData({ cancelingId: '' });
        }
      },
    });
  },
});
