# 会议室预约系统接口设计草案

## 1. 说明

- 当前接口已进入按 `会议系统需求分析.txt` 的对齐迭代，优先支撑 4 个固定会议室的智能预约和可视化管理
- 接口路径以 `/api` 作为统一前缀
- 返回结构统一为成功或失败响应，便于前端统一处理
- 当前原型通过请求头 `x-user-id` 识别当前用户身份
- 管理端接口需要 `x-user-id` 对应管理员用户，否则返回无权限错误
- 会议室实时状态需区分 `available`、`in_use`、`reserved`，管理态仍保留 `maintenance`、`disabled` 等不可预约状态

## 2. 通用响应格式

### 成功响应

```json
{
  "success": true,
  "message": "ok",
  "data": {}
}
```

### 失败响应

```json
{
  "success": false,
  "message": "参数错误",
  "data": null
}
```

## 3. 用户端接口

### 3.0 获取登录配置

- 方法：`GET`
- 路径：`/api/auth/config`
- 作用：返回当前环境是否已开启真实微信登录能力
- 返回建议字段：`wechatLoginEnabled`、`adminBindingEnabled`、`tips`

### 3.0A 登录

- 方法：`POST`
- 路径：`/api/auth/login`
- 作用：支持真实微信登录和开发联调登录
- 说明：
  - 真实登录：传 `code`，由后端调用 `jscode2session` 获取 `openid`
  - 本地联调：当后端未配置微信凭据时，仍接收 `code`，但会按本地模拟规则生成测试 `openid`
  - 管理员绑定：若真实微信登录后的 `openid` 命中 `ADMIN_OPEN_IDS`，后端会自动赋予管理员角色

### 3.0B 获取当前用户资料

- 方法：`GET`
- 路径：`/api/users/me`
- 作用：返回当前登录用户的资料信息，供小程序展示和编辑页初始化使用

### 3.0C 更新当前用户资料

- 方法：`PUT`
- 路径：`/api/users/me`
- 请求体字段：`name`、`department`、`phone`
- 作用：更新当前登录用户的姓名、部门和手机号
- 说明：仅允许修改当前登录用户自己的资料，不涉及角色变更

### 3.1 获取首页概览

- 方法：`GET`
- 路径：`/api/dashboard`
- 作用：返回今日概览、空闲会议室数量、近期预约信息

### 3.2 获取会议室列表

- 方法：`GET`
- 路径：`/api/rooms`
- 支持参数：`date`、`capacity`、`keyword`、`status`
- 作用：获取会议室列表，并支持条件筛选和按人数推荐最合适会议室
- 返回补充字段建议：`display_status`、`recommended`、`recommend_reason`

### 3.3 获取会议室详情

- 方法：`GET`
- 路径：`/api/rooms/:id`
- 支持参数：`date`、`view`
- 作用：获取会议室详情和指定日期的预约时间安排
- 说明：后续支持按 `view=week` 或 `view=month` 返回周视图/月视图占用数据

### 3.4 获取我的预约

- 方法：`GET`
- 路径：`/api/reservations`
- 支持参数：`userId`
- 作用：获取当前用户的预约列表
- 说明：若传入 `userId`，必须与当前请求头中的 `x-user-id` 一致
- 返回状态说明：预约记录展示状态会区分 `booked`（待开始）、`in_progress`（进行中）、`completed`（已结束）、`cancelled`（已取消）

### 3.5 创建预约

- 方法：`POST`
- 路径：`/api/reservations`
- 请求体字段：`roomId`、`userId`、`title`、`reservationDate`、`startTime`、`endTime`、`attendeeCount`、`purpose`
- 作用：提交新的预约记录，并由服务端完成规则和冲突校验
- 说明：`userId` 必须与当前请求头中的 `x-user-id` 一致
- 特殊校验：允许背靠背预约；`0号会议室` 周五下午自动锁定时不允许创建普通预约

### 3.8 获取会议室日历视图

- 方法：`GET`
- 路径：`/api/calendar`
- 支持参数：`view`、`date`
- 作用：返回周视图或月视图下各会议室的占用情况
- 说明：`view` 取值为 `week` 或 `month`

### 3.6 取消预约

- 方法：`POST`
- 路径：`/api/reservations/:id/cancel`
- 请求体字段：`userId`
- 作用：取消尚未开始的预约
- 说明：仅允许取消当前登录用户自己的预约

### 3.7 获取通知列表

- 方法：`GET`
- 路径：`/api/notifications`
- 支持参数：`userId`
- 作用：获取当前用户相关通知
- 说明：仅允许查看当前登录用户自己的通知

## 4. 管理端接口

- 说明：以下接口均要求请求头 `x-user-id` 对应管理员身份

### 4.1 获取预约规则

- 方法：`GET`
- 路径：`/api/admin/rules`

### 4.2 更新预约规则

- 方法：`PUT`
- 路径：`/api/admin/rules`
- 请求体字段：`startHour`、`endHour`、`maxDaysInAdvance`、`maxDurationMinutes`
- 作用：管理员修改系统预约规则，保存后作用于后续新建预约
- 说明：系统已固定支持背靠背预约，规则页不再配置连续预约开关

### 4.3 获取全部预约

- 方法：`GET`
- 路径：`/api/admin/reservations`
- 支持参数：`date`、`roomId`、`status`、`keyword`
- 作用：获取全部预约记录，并支持按日期、会议室、状态筛选；关键词可匹配会议主题、预约人、会议室名称或位置
- 说明：`status` 支持按 `booked`、`in_progress`、`completed`、`cancelled` 筛选展示状态

### 4.4 获取会议室列表

- 方法：`GET`
- 路径：`/api/admin/rooms`
- 支持参数：`floor`、`status`、`keyword`
- 作用：获取管理员会议室列表，并支持按楼层、状态筛选；关键词可匹配会议室名称、位置、描述和设备信息

### 4.4A 获取会议室统计信息

- 方法：`GET`
- 路径：`/api/admin/stats`
- 支持参数：`startDate`、`endDate`
- 作用：返回会议室使用次数、使用率、高峰时段和热门会议室排行
- 返回重点：统计概览、会议室明细、热门排行

### 4.4B 获取用户列表

- 方法：`GET`
- 路径：`/api/admin/users`
- 支持参数：`keyword`、`role`
- 作用：获取用户列表，并支持按角色和关键词筛选

### 4.4C 修改用户角色

- 方法：`PUT`
- 路径：`/api/admin/users/:id/role`
- 请求体字段：`role`
- 作用：将指定用户设为管理员或普通用户
- 说明：当前登录管理员不能在该接口中修改自己的角色

### 4.5 新增会议室

- 方法：`POST`
- 路径：`/api/admin/rooms`
- 说明：当前需求场景下默认围绕 4 个固定会议室管理，新增能力保留为扩展入口

### 4.6 更新会议室

- 方法：`PUT`
- 路径：`/api/admin/rooms/:id`
- 说明：支持维护会议室基础信息、设备故障标记和特殊规则配置字段

### 4.7 删除会议室

- 方法：`DELETE`
- 路径：`/api/admin/rooms/:id`
- 作用：管理员删除无有效预约占用的会议室

### 4.8 管理员取消预约

- 方法：`POST`
- 路径：`/api/admin/reservations/:id/cancel`
- 作用：管理员取消异常或需要终止的有效预约

### 4.9 管理特殊时段规则

- 方法：`GET`、`POST`、`PUT`、`DELETE`
- 路径：`/api/admin/special-rules`
- 作用：维护特殊时段配置，如 `0号会议室` 周五下午自动锁定
- 支持字段：`roomId`、`mode`、`weekday`、`date`、`startTime`、`endTime`、`title`、`reason`

## 5. 首版接口优先级

### 第一优先级

- `GET /api/dashboard`
- `GET /api/rooms`
- `GET /api/rooms/:id`
- `GET /api/reservations`
- `POST /api/reservations`
- `POST /api/reservations/:id/cancel`
- `GET /api/calendar`

### 第二优先级

- `GET /api/notifications`
- `GET /api/admin/stats`
- 管理员相关接口

## 6. 核心校验逻辑

- 校验会议室是否存在且状态为可预约
- 校验参会人数不能超过会议室容量
- 校验预约时间字段格式合法
- 校验开始时间必须早于结束时间
- 校验预约时间必须落在规则允许范围内
- 校验同一会议室同一日期内不存在时间冲突预约
- 首尾相接不视为冲突，需支持背靠背预约
- 校验 `0号会议室` 周五下午自动锁定规则
- 基于当前时间计算会议室展示状态：空闲、使用中、已预约
- 基于参会人数对候选会议室进行推荐排序
