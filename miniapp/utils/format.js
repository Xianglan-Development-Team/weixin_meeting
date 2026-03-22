function roomStatusText(status) {
  if (status === 'available') return '空闲';
  if (status === 'in_use') return '使用中';
  if (status === 'reserved') return '已预约';
  if (status === 'locked') return '已锁定';
  if (status === 'maintenance') return '维护中';
  if (status === 'disabled') return '已停用';
  return '未知';
}

function roomStatusClass(status) {
  if (status === 'available') return 'pill pill--ok';
  if (status === 'reserved') return 'pill pill--warn';
  if (status === 'in_use') return 'pill pill--busy';
  if (status === 'locked') return 'pill pill--lock';
  return 'pill pill--off';
}

function reservationStatusText(status) {
  if (status === 'booked') return '已预约';
  if (status === 'in_progress') return '进行中';
  if (status === 'cancelled') return '已取消';
  if (status === 'completed') return '已完成';
  return '未知';
}

function notificationTypeText(type) {
  if (type === 'reservation_success') return '预约成功';
  if (type === 'reservation_cancelled') return '预约取消';
  return '系统通知';
}

function formatDateTimeText(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

module.exports = {
  roomStatusText,
  roomStatusClass,
  reservationStatusText,
  notificationTypeText,
  formatDateTimeText,
};
