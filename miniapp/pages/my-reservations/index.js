const { request } = require('../../utils/request');
const { reservationStatusText } = require('../../utils/format');
const { requireLogin } = require('../../utils/auth');

function buildSections(list) {
  const groups = [
    { key: 'booked', title: '待开始' },
    { key: 'in_progress', title: '进行中' },
    { key: 'completed', title: '已完成' },
    { key: 'cancelled', title: '已取消' },
  ];

  return groups
    .map((group) => ({
      title: group.title,
      items: list.filter((item) => item.status === group.key),
    }))
    .filter((group) => group.items.length > 0);
}

Page({
  data: {
    reservations: [],
    sections: [],
  },

  onShow() {
    if (!requireLogin({ message: '请先登录后查看我的预约' })) {
      this.setData({ reservations: [], sections: [] });
      return;
    }

    this.loadReservations();
  },

  async loadReservations() {
    const currentUser = requireLogin({ message: '请先登录后查看我的预约', redirect: false });
    if (!currentUser) {
      return;
    }

    try {
      const list = await request({
        url: '/reservations',
        data: { userId: currentUser.id },
      });

      this.setData({
        reservations: list.map((item) => ({
          ...item,
          roomName: item.room ? item.room.name : '未知会议室',
          statusText: reservationStatusText(item.status),
        })),
        sections: buildSections(
          list.map((item) => ({
            ...item,
            roomName: item.room ? item.room.name : '未知会议室',
            statusText: reservationStatusText(item.status),
          }))
        ),
      });
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
    }
  },

  async cancelReservation(e) {
    const id = e.currentTarget.dataset.id;
    const currentUser = requireLogin({ message: '请先登录后取消预约', redirect: false });
    if (!currentUser) {
      return;
    }

    wx.showModal({
      title: '取消预约',
      content: '确认取消这条预约吗？',
      success: async (result) => {
        if (!result.confirm) {
          return;
        }

        try {
          await request({
            url: `/reservations/${id}/cancel`,
            method: 'POST',
            data: { userId: currentUser.id },
          });

          wx.showToast({ title: '已取消', icon: 'success' });
          this.loadReservations();
        } catch (error) {
          wx.showToast({ title: error.message, icon: 'none' });
        }
      },
    });
  },
});
