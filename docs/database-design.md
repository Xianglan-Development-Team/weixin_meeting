# 会议室预约系统数据库设计草案

## 1. 设计说明

- 当前首版后端使用 JSON 文件模拟数据持久化
- 数据结构按后续可迁移到关系型数据库的方式设计
- 字段命名统一使用小写加下划线风格，接口返回时可再做格式转换

## 2. 数据表设计

### 2.1 users

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 用户唯一标识 |
| open_id | string | 微信用户 openId，占位字段 |
| name | string | 用户姓名 |
| department | string | 所属部门 |
| role | string | 角色，`user` 或 `admin` |
| phone | string | 联系电话 |
| created_at | string | 创建时间 |
| updated_at | string | 更新时间 |

### 2.2 meeting_rooms

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 会议室唯一标识 |
| name | string | 会议室名称 |
| location | string | 位置 |
| floor | string | 楼层 |
| capacity | number | 容纳人数 |
| equipment | string[] | 设备列表 |
| status | string | 状态，`available`、`maintenance`、`disabled` |
| description | string | 描述信息 |
| cover_image | string | 封面图 |
| created_at | string | 创建时间 |
| updated_at | string | 更新时间 |

### 2.3 reservations

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 预约唯一标识 |
| room_id | string | 会议室 ID |
| user_id | string | 预约人 ID |
| title | string | 会议主题 |
| reservation_date | string | 预约日期，格式 `YYYY-MM-DD` |
| start_time | string | 开始时间，格式 `HH:mm` |
| end_time | string | 结束时间，格式 `HH:mm` |
| attendee_count | number | 参会人数 |
| purpose | string | 用途说明 |
| status | string | 状态，`booked`、`cancelled`、`completed` |
| created_at | string | 创建时间 |
| updated_at | string | 更新时间 |

### 2.4 booking_rules

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 规则唯一标识 |
| start_hour | string | 每日最早可预约时间 |
| end_hour | string | 每日最晚可预约时间 |
| max_days_in_advance | number | 最多可提前预约天数 |
| max_duration_minutes | number | 单次最长预约时长 |
| allow_continuous_booking | boolean | 是否允许连续预约 |
| updated_at | string | 更新时间 |

### 2.5 notifications

| 字段名 | 类型 | 说明 |
| --- | --- | --- |
| id | string | 通知唯一标识 |
| user_id | string | 接收用户 ID |
| reservation_id | string | 关联预约 ID |
| type | string | 通知类型 |
| title | string | 通知标题 |
| content | string | 通知内容 |
| is_read | boolean | 是否已读 |
| created_at | string | 创建时间 |

## 3. 实体关系说明

- 一个用户可以创建多条预约记录
- 一个会议室可以对应多条预约记录
- 一条预约记录属于一个用户和一个会议室
- 一条预约记录可关联多条通知记录

## 4. 首版建议索引思路

如果后续迁移到 MySQL，可优先建立以下索引：

- `meeting_rooms.status`
- `reservations.room_id + reservation_date`
- `reservations.user_id`
- `reservations.status`

## 5. 首版数据校验要求

- `meeting_rooms.capacity` 必须大于 0
- `reservations.start_time` 必须早于 `reservations.end_time`
- `reservations.attendee_count` 不能超过会议室容量
- `reservations.status` 仅允许在预定义状态范围内变化
- 已取消预约不能再次取消
