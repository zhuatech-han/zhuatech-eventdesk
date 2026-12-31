/* 知华科技（上海如静知华信息科技有限公司） · https://www.zhuatech.cn/ · 商业授权微信 zhuatech / zhuatech2 */
import { randomUUID, randomBytes } from 'node:crypto'
const date = (n) => new Date(n + 28800000).toISOString().slice(0, 10)
const valid = (v, m = '请检查填写内容') => {
  if (!v) throw Error(m)
}
const clean = (v, max, min = 1) => {
  valid(
    typeof v === 'string' &&
      v.trim().length >= min &&
      v.trim().length <= max &&
      !/[\x00-\x1f]/.test(v),
  )
  return v.trim()
}
function mobile(v) {
  valid(typeof v === 'string' && /^1[3-9]\d{9}$/.test(v), '请填写正确的手机号')
  return v
}

const live = (t) => ['waiting', 'pending', 'approved'].includes(t.status)
const occupies = (t) =>
  ['pending', 'approved', 'inside', 'departed'].includes(t.status)
const canGate = (r) => r === 'admin' || r === 'gate' || r.endsWith('+gate')
const team = (role, t) => role === 'admin' || role.split('+')[0] === t.service
const review = (role, t) =>
  role === 'admin' || (t.mode === 'team' && team(role, t))
const badge = () => randomBytes(6).toString('hex').toUpperCase()

export const initial = () => ({ seq: 0, events: [], entries: [], blocks: [] })
export function advance(q, now) {
  let changed = false
  for (const t of q.entries)
    if (live(t) && now >= t.end) {
      t.status = 'expired'
      delete t.pass
      t.version++
      changed = true
    }
  return changed
}
const num = (n, max, min = 1) => Number.isSafeInteger(n) && n >= min && n <= max
const forEvent = (q, e) => q.entries.filter((t) => t.eventId === e.id)
const seats = (rows) => rows.reduce((n, t) => n + t.size, 0)
const available = (rows, e) => e.capacity - seats(rows.filter(occupies))
const open = (e, now) => !e.paused && now >= e.open && now < e.close
function allocate(t, now) {
  t.status = t.mode === 'auto' ? 'approved' : 'pending'
  if (t.status === 'approved') {
    t.pass = badge()
    t.approver = '系统'
    t.reviewed = now
  }
}
// 按报名先后整组递补，首组人数超过余位时保留其顺位。
function promote(q, e, now) {
  if (!open(e, now)) return
  const rows = forEvent(q, e)
  let left = available(rows, e)
  for (const t of rows.filter((t) => t.status === 'waiting').reverse()) {
    if (t.size > left) break
    left -= t.size
    allocate(t, now)
    t.promoted = now
    t.version++
  }
}
function publish(q, b, site, now) {
  const {
    service,
    start,
    end,
    open,
    close,
    capacity,
    limit,
    price,
    mode,
    wait,
  } = b
  valid(Object.hasOwn(site.services, service) && typeof service === 'string')
  valid(
    [open, close, start, end].every((n) => num(n, 253402214399999)) &&
      open < close &&
      close > now &&
      start < end &&
      close <= end &&
      start <= end - 60000,
    '请核对报名和活动起止时间',
  )
  valid(
    num(capacity, 9999) &&
      num(limit, Math.min(10, capacity)) &&
      num(price, 9999900, 0),
    '请核对名额、人数与费用',
  )
  valid(['auto', 'team', 'admin'].includes(mode) && typeof wait === 'boolean')
  const id = 'E' + String(q.events.length + 1).padStart(4, '0')
  q.events.unshift({
    id,
    version: 1,
    title: clean(b.title, 48),
    venue: clean(b.venue, 80),
    intro: clean(b.intro, 240),
    question: clean(b.question ?? '', 32, 0),
    service,
    start,
    end,
    open,
    close,
    capacity,
    limit,
    price,
    mode,
    wait,
    paused: false,
  })
  return id
}
function identity(b, site, e) {
  const name = clean(b.name, 20),
    phone = mobile(b.phone)
  const party = b.party ?? []
  valid(Array.isArray(party) && party.length < e.limit, '超过单次报名人数')
  const names = party.map((v) => clean(v, 20))
  valid(
    new Set([name, ...names]).size === names.length + 1,
    '同行人姓名不可重复',
  )
  return {
    name,
    phone,
    company: clean(b.company ?? '', 50, site.companyRequired ? 1 : 0),
    party: names,
    size: 1 + names.length,
    answer: e.question ? clean(b.answer, 80) : '',
  }
}
function lookup(q, b, now) {
  const pass = clean(b.pass, 12, 12).toUpperCase()
  const t = q.entries.find((v) => v.pass === pass && v.status === 'approved')
  valid(t && now < t.end, '报名码无效或已使用')
  valid(now >= t.start, '活动尚未开始')
  valid(!q.blocks.some((x) => x.phone === t.phone), '已限制入场')
  return t
}
// All writes run against an isolated snapshot under the Spring transaction's store lock.
export function change(q, b, owner, site, role, now, operator) {
  const { op } = b

  if (['publish', 'toggle', 'expand', 'settle', 'refund'].includes(op))
    valid(role === 'admin', '需要管理员权限')
  if (op === 'publish') return publish(q, b, site, now)
  if (op === 'toggle' || op === 'expand') {
    const e = q.events.find((x) => x.id === b.id)
    valid(e && e.version === b.version && now < e.close, '活动已更新或已截止')
    if (op === 'toggle') e.paused = !e.paused
    else {
      valid(num(b.capacity, 9999, e.capacity + 1), '请输入更大的名额上限')
      e.capacity = b.capacity
    }
    e.version++
    promote(q, e, now)
    return e.id
  }
  if (op === 'block' || op === 'unblock') {
    valid(role === 'admin')
    if (op === 'unblock') {
      const index = q.blocks.findIndex((v) => v.id === b.id)
      valid(index >= 0, '记录已更新')
      return q.blocks.splice(index, 1)[0].id
    }
    const phone = mobile(b.phone)
    valid(!q.blocks.some((x) => x.phone === phone), '已在限制名单中')
    const block = {
      id: randomUUID(),
      phone,
      reason: clean(b.reason, 80),
      at: now,
      operator,
    }
    q.blocks.unshift(block)
    for (const t of q.entries)
      if (t.phone === phone && live(t)) {
        t.status = 'revoked'
        t.reason = '报名已撤销，请联系现场'
        t.version++
        t.reviewed = now
        t.approver = operator
        delete t.pass
      }
    for (const e of q.events) promote(q, e, now)
    return block.id
  }

  if (op === 'apply' || op === 'counter') {
    const offline = op === 'counter'
    valid(
      offline ? canGate(role) : owner && b.agree === true,
      '请先确认报名授权',
    )
    const e = q.events.find((x) => x.id === b.eventId)
    valid(e && open(e, now), '报名未开放')
    valid(
      e.version === b.eventVersion && site.version === b.siteVersion,
      '设置已更新，请核对活动',
    )
    valid(
      typeof b.request === 'string' &&
        /^[a-f0-9]{32}$/.test(b.request) &&
        !q.entries.some((t) => t.request === b.request),
      '请勿重复提交',
    )
    const t = identity(b, site, e)
    valid(!q.blocks.some((x) => x.phone === t.phone), '请联系主办方')
    const rows = forEvent(q, e)
    valid(
      !rows.some((x) => x.phone === t.phone && (occupies(x) || live(x))),
      '该手机号已报名',
    )
    const queue =
      rows.some((x) => x.status === 'waiting') || available(rows, e) < t.size
    valid(!queue || (e.wait && b.wait === true), '余位不足，请确认是否候补')
    Object.assign(t, {
      id: randomUUID(),
      code: 'R' + String(++q.seq).padStart(6, '0'),
      at: now,
      request: b.request,
      owner: offline ? null : owner,
      version: 1,
      source: offline ? '现场' : '线上',
      service: e.service,
      host: site.hosts[e.service],
      createdBy: operator,
      eventId: e.id,
      title: e.title,
      venue: e.venue,
      question: e.question,
      start: e.start,
      end: e.end,
      day: date(e.start),
      mode: e.mode,
      due: t.size * e.price,
      net: 0,
    })
    if (queue) t.status = 'waiting'
    else allocate(t, now)
    q.entries.unshift(t)
    return t.code
  }
  if (op === 'verify') {
    valid(canGate(role))
    return lookup(q, b, now).code
  }
  const t = q.entries.find((v) => v.id === b.id)
  valid(t && t.version === b.version, '记录已变化，请刷新')
  const e = q.events.find((x) => x.id === t.eventId)
  if (op === 'settle') {
    valid(t.status === 'approved' && t.due > 0 && !t.net, '当前不可登记收款')
    t.net = t.due
    t.paidAt = now
  } else if (op === 'refund') {
    valid(
      t.net > 0 && ['revoked', 'expired', 'cancelled'].includes(t.status),
      '当前不可登记退款',
    )
    t.net = 0
    t.refunded = now
  } else if (op === 'cancel') {
    valid(owner && t.owner === owner && live(t), '不可取消')
    t.status = 'cancelled'
    delete t.pass
  } else if (['approve', 'reject', 'revoke'].includes(op)) {
    valid(review(role, t), '无审批权限')
    valid(
      t.status === (op === 'revoke' ? 'approved' : 'pending'),
      '当前状态不可审批',
    )
    if (op === 'approve') {
      t.pass = badge()
      t.status = 'approved'
    } else {
      delete t.pass
      t.reason = clean(b.reason, 80)
      t.status = op === 'reject' ? 'rejected' : 'revoked'
    }
    t.approver = operator
    t.reviewed = now
  } else if (op === 'enter') {
    valid(canGate(role) && t.net === t.due, '请核对签到权限和收款记录')
    valid(
      t.status === 'approved' && t.start <= now && now < t.end,
      '不在可入场时段',
    )
    valid(
      t.source === '现场' ? b.checked === true : lookup(q, b, now) === t,
      '请核对报名凭证',
    )
    t.status = 'inside'
    t.arrived = now
    t.entryBy = operator
    delete t.pass
  } else if (op === 'leave') {
    valid(canGate(role) && t.status === 'inside', '该报名人未入场')
    t.status = 'departed'
    t.departed = now
    t.exitBy = operator
  } else throw Error('无效操作')
  t.version++
  if (!occupies(t)) promote(q, e, now)
  return t.code
}
export function snapshot(q, owner, role, site, now) {
  const entries = []
  const positions = new Map()
  const events = q.events.map((e) => {
    const rows = forEvent(q, e),
      queue = rows.filter((x) => x.status === 'waiting').reverse()
    queue.forEach((x, i) => positions.set(x.id, i + 1))
    return {
      ...e,
      left: available(rows, e),
      waiting: queue.length,
      active: open(e, now),
      checked:
        role === 'admin' ? seats(rows.filter((x) => x.arrived)) : undefined,
    }
  })
  for (const t of q.entries) {
    const mine = !!owner && t.owner === owner
    const managed =
      team(role, t) ||
      (canGate(role) &&
        (['approved', 'inside', 'departed'].includes(t.status) ||
          t.source === '现场'))
    if (!mine && !managed) continue
    const {
      owner: cookie,
      request,
      pass,
      createdBy,
      approver,
      entryBy,
      exitBy,
      ...v
    } = t
    entries.push({
      ...v,
      position: positions.get(t.id),
      mine,
      managed,
      reviewable: review(role, t),
      ...(mine && t.status === 'approved' ? { pass } : {}),
      ...(managed ? { createdBy, approver, entryBy, exitBy } : {}),
    })
  }
  return {
    site,
    now,
    entries,
    events,
    blocks: role === 'admin' ? q.blocks : [],
    scope: role,
  }
}
