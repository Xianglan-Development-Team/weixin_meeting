const { request } = require('../../utils/request');
const { roomStatusText, roomStatusClass } = require('../../utils/format');
const { requireAdminPage } = require('../../utils/auth');

const FILTER_STATUS_OPTIONS = [
  { label: '全部状态', value: '' },
  { label: '空闲', value: 'available' },
  { label: '维护中', value: 'maintenance' },
  { label: '已停用', value: 'disabled' },
];

const RULE_MODE_OPTIONS = [
  { label: '每周重复', value: 'weekly' },
  { label: '指定日期', value: 'date' },
];

const WEEKDAY_OPTIONS = [
  { label: '周日', value: 0 },
  { label: '周一', value: 1 },
  { label: '周二', value: 2 },
  { label: '周三', value: 3 },
  { label: '周四', value: 4 },
  { label: '周五', value: 5 },
  { label: '周六', value: 6 },
];

function todayText() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createEmptyRoomForm() {
  return {
    name: '',
    location: '',
    floor: '',
    capacity: '',
    equipment: '',
    status: 'available',
    description: '',
    remarks: '',
    faultNote: '',
  };
}

function createEmptySpecialRuleForm(defaultRoomId) {
  return {
    roomId: defaultRoomId || '',
    mode: 'weekly',
    weekday: 5,
    date: todayText(),
    startTime: '14:00',
    endTime: '18:00',
    title: '',
    reason: '',
  };
}

Page({
  data: {
    rooms: [],
    loading: false,
    deletingId: '',
    specialRules: [],
    ruleSaving: false,
    editingRuleId: '',
    filters: {
      floor: '',
      status: '',
      keyword: '',
    },
    floorOptions: [{ label: '全部楼层', value: '' }],
    floorPickerIndex: 0,
    filterStatusOptions: FILTER_STATUS_OPTIONS,
    filterStatusIndex: 0,
    showForm: false,
    editId: '',
    saving: false,
    formStatusIndex: 0,
    form: createEmptyRoomForm(),
    statusOptions: ['available', 'maintenance', 'disabled'],
    statusTexts: {
      available: '空闲',
      maintenance: '维护中',
      disabled: '已停用',
    },
    roomRuleOptions: [],
    roomRuleIndex: 0,
    ruleModeOptions: RULE_MODE_OPTIONS,
    ruleModeIndex: 0,
    weekdayOptions: WEEKDAY_OPTIONS,
    weekdayIndex: 5,
    specialRuleForm: createEmptySpecialRuleForm(''),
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

  findOptionIndex(options, value) {
    const index = options.findIndex((item) => item.value === value);
    return index === -1 ? 0 : index;
  },

  buildQuery() {
    const { filters } = this.data;
    const query = {};

    if (filters.floor) {
      query.floor = filters.floor;
    }

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.keyword.trim()) {
      query.keyword = filters.keyword.trim();
    }

    return query;
  },

  formatRooms(rooms) {
    return rooms.map((item) => ({
      ...item,
      statusText: roomStatusText(item.status),
      statusClass: roomStatusClass(item.status),
      equipmentText: item.equipment.length ? item.equipment.join(' / ') : '暂无设备配置',
      remarksText: item.remarks || '暂无备注',
      faultText: item.fault_note || '当前无设备故障标记',
    }));
  },

  formatSpecialRules(rules) {
    return rules.map((item) => ({
      ...item,
      roomName: item.room ? item.room.name : '未知会议室',
      modeText:
        item.mode === 'date'
          ? item.date
          : (WEEKDAY_OPTIONS.find((option) => option.value === item.weekday) || { label: '每周' }).label,
    }));
  },

  async loadPageData() {
    const token = this.createLoadToken();
    this.setData({ loading: true });

    try {
      const [allRooms, rooms, specialRules] = await Promise.all([
        request({ url: '/admin/rooms' }),
        request({
          url: '/admin/rooms',
          data: this.buildQuery(),
        }),
        request({ url: '/admin/special-rules' }),
      ]);

      if (!this.isActiveLoadToken(token)) {
        return;
      }

      const floorOptions = [{ label: '全部楼层', value: '' }].concat(
        Array.from(new Set(allRooms.map((item) => item.floor).filter(Boolean)))
          .sort()
          .map((item) => ({
            label: item,
            value: item,
          }))
      );
      const roomRuleOptions = allRooms.map((item) => ({ label: item.name, value: item.id }));
      const defaultRoomId = roomRuleOptions[0] ? roomRuleOptions[0].value : '';
      const currentRoomId = this.data.specialRuleForm.roomId || defaultRoomId;

      this.setData({
        floorOptions,
        floorPickerIndex: this.findOptionIndex(floorOptions, this.data.filters.floor),
        rooms: this.formatRooms(rooms),
        roomRuleOptions,
        roomRuleIndex: this.findOptionIndex(roomRuleOptions, currentRoomId),
        specialRules: this.formatSpecialRules(specialRules),
        specialRuleForm: {
          ...this.data.specialRuleForm,
          roomId: currentRoomId,
        },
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

  async loadRooms() {
    const token = this.createLoadToken();
    this.setData({ loading: true });

    try {
      const rooms = await request({
        url: '/admin/rooms',
        data: this.buildQuery(),
      });

      if (!this.isActiveLoadToken(token)) {
        return;
      }

      this.setData({
        rooms: this.formatRooms(rooms),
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

  onFloorChange(e) {
    const floorPickerIndex = Number(e.detail.value);
    const option = this.data.floorOptions[floorPickerIndex] || this.data.floorOptions[0];

    this.setData(
      {
        floorPickerIndex,
        'filters.floor': option.value,
      },
      () => this.loadRooms()
    );
  },

  onFilterStatusChange(e) {
    const filterStatusIndex = Number(e.detail.value);
    const option = this.data.filterStatusOptions[filterStatusIndex] || this.data.filterStatusOptions[0];

    this.setData(
      {
        filterStatusIndex,
        'filters.status': option.value,
      },
      () => this.loadRooms()
    );
  },

  onKeywordInput(e) {
    this.setData({ 'filters.keyword': e.detail.value });
  },

  onSearch() {
    if (this.data.loading || this.data.deletingId || this.data.saving || this.data.ruleSaving) {
      return;
    }

    this.loadRooms();
  },

  onReset() {
    if (this.data.loading || this.data.deletingId || this.data.saving || this.data.ruleSaving) {
      return;
    }

    this.setData(
      {
        filters: {
          floor: '',
          status: '',
          keyword: '',
        },
        floorPickerIndex: 0,
        filterStatusIndex: 0,
      },
      () => this.loadRooms()
    );
  },

  openCreateForm() {
    if (this.data.loading || this.data.deletingId || this.data.saving || this.data.ruleSaving) {
      return;
    }

    this.setData({
      showForm: true,
      editId: '',
      formStatusIndex: 0,
      form: createEmptyRoomForm(),
    });
  },

  openEditForm(e) {
    if (this.data.loading || this.data.deletingId || this.data.saving || this.data.ruleSaving) {
      return;
    }

    const room = this.data.rooms.find((item) => item.id === e.currentTarget.dataset.id);
    if (!room) {
      return;
    }

    this.setData({
      showForm: true,
      editId: room.id,
      formStatusIndex: Math.max(this.data.statusOptions.indexOf(room.status), 0),
      form: {
        name: room.name,
        location: room.location,
        floor: room.floor,
        capacity: String(room.capacity),
        equipment: room.equipment.join(', '),
        status: room.status,
        description: room.description,
        remarks: room.remarks || '',
        faultNote: room.fault_note || '',
      },
    });
  },

  closeForm() {
    this.setData({ showForm: false, editId: '' });
  },

  updateField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`form.${key}`]: e.detail.value });
  },

  updateStatus(e) {
    const formStatusIndex = Number(e.detail.value);
    const status = this.data.statusOptions[formStatusIndex];
    this.setData({ formStatusIndex, 'form.status': status });
  },

  async submitForm() {
    if (this.data.saving) {
      return;
    }

    this.setData({ saving: true });
    try {
      const payload = {
        ...this.data.form,
        capacity: Number(this.data.form.capacity),
      };

      if (this.data.editId) {
        await request({
          url: `/admin/rooms/${this.data.editId}`,
          method: 'PUT',
          data: payload,
        });
      } else {
        await request({
          url: '/admin/rooms',
          method: 'POST',
          data: payload,
        });
      }

      wx.showToast({ title: this.data.editId ? '已更新' : '已创建', icon: 'success' });
      this.setData({ showForm: false, editId: '', saving: false });
      this.loadPageData();
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
      this.setData({ saving: false });
    }
  },

  deleteRoom(e) {
    if (this.data.loading || this.data.deletingId || this.data.saving) {
      return;
    }

    const id = e.currentTarget.dataset.id;

    wx.showModal({
      title: '删除会议室',
      content: '确认删除这个会议室吗？若存在有效预约将无法删除。',
      success: async (result) => {
        if (!result.confirm) {
          return;
        }

        try {
          this.setData({ deletingId: id });
          await request({
            url: `/admin/rooms/${id}`,
            method: 'DELETE',
          });
          wx.showToast({ title: '已删除', icon: 'success' });
          await this.loadPageData();
        } catch (error) {
          wx.showToast({ title: error.message, icon: 'none' });
        } finally {
          this.setData({ deletingId: '' });
        }
      },
    });
  },

  onRuleRoomChange(e) {
    const roomRuleIndex = Number(e.detail.value);
    const option = this.data.roomRuleOptions[roomRuleIndex] || this.data.roomRuleOptions[0] || { value: '' };
    this.setData({
      roomRuleIndex,
      'specialRuleForm.roomId': option.value,
    });
  },

  onRuleModeChange(e) {
    const ruleModeIndex = Number(e.detail.value);
    const option = this.data.ruleModeOptions[ruleModeIndex] || this.data.ruleModeOptions[0];
    this.setData({
      ruleModeIndex,
      'specialRuleForm.mode': option.value,
    });
  },

  onWeekdayChange(e) {
    const weekdayIndex = Number(e.detail.value);
    const option = this.data.weekdayOptions[weekdayIndex] || this.data.weekdayOptions[0];
    this.setData({
      weekdayIndex,
      'specialRuleForm.weekday': option.value,
    });
  },

  updateSpecialRuleField(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [`specialRuleForm.${key}`]: e.detail.value });
  },

  editSpecialRule(e) {
    if (this.data.ruleSaving) {
      return;
    }

    const rule = this.data.specialRules.find((item) => item.id === e.currentTarget.dataset.id);
    if (!rule) {
      return;
    }

    this.setData({
      editingRuleId: rule.id,
      roomRuleIndex: this.findOptionIndex(this.data.roomRuleOptions, rule.room_id),
      ruleModeIndex: this.findOptionIndex(this.data.ruleModeOptions, rule.mode),
      weekdayIndex: this.findOptionIndex(this.data.weekdayOptions, rule.weekday),
      specialRuleForm: {
        roomId: rule.room_id,
        mode: rule.mode,
        weekday: rule.weekday,
        date: rule.date || todayText(),
        startTime: rule.start_time,
        endTime: rule.end_time,
        title: rule.title || '',
        reason: rule.reason || '',
      },
    });
  },

  resetSpecialRuleForm() {
    const defaultRoomId = this.data.roomRuleOptions[0] ? this.data.roomRuleOptions[0].value : '';
    this.setData({
      editingRuleId: '',
      roomRuleIndex: 0,
      ruleModeIndex: 0,
      weekdayIndex: 5,
      specialRuleForm: createEmptySpecialRuleForm(defaultRoomId),
    });
  },

  async submitSpecialRule() {
    if (this.data.ruleSaving) {
      return;
    }

    this.setData({ ruleSaving: true });
    try {
      const payload = { ...this.data.specialRuleForm };
      if (this.data.editingRuleId) {
        await request({
          url: `/admin/special-rules/${this.data.editingRuleId}`,
          method: 'PUT',
          data: payload,
        });
      } else {
        await request({
          url: '/admin/special-rules',
          method: 'POST',
          data: payload,
        });
      }

      wx.showToast({ title: this.data.editingRuleId ? '已更新锁定规则' : '已新增锁定规则', icon: 'success' });
      this.setData({ ruleSaving: false });
      this.resetSpecialRuleForm();
      this.loadPageData();
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
      this.setData({ ruleSaving: false });
    }
  },

  deleteSpecialRule(e) {
    if (this.data.ruleSaving) {
      return;
    }

    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除特殊时段',
      content: '确认删除这条特殊锁定规则吗？',
      success: async (result) => {
        if (!result.confirm) {
          return;
        }

        try {
          this.setData({ ruleSaving: true });
          await request({
            url: `/admin/special-rules/${id}`,
            method: 'DELETE',
          });
          wx.showToast({ title: '已删除锁定规则', icon: 'success' });
          this.setData({ ruleSaving: false });
          this.resetSpecialRuleForm();
          this.loadPageData();
        } catch (error) {
          wx.showToast({ title: error.message, icon: 'none' });
          this.setData({ ruleSaving: false });
        }
      },
    });
  },
});
