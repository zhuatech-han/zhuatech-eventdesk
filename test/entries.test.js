/* 知华科技（上海如静知华信息科技有限公司） · https://www.zhuatech.cn/ · 商业授权微信 zhuatech / zhuatech2 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { randomBytes } from 'node:crypto'
import { initial, change, snapshot, advance } from '../entries.js'
import { loadSite, validateSite } from '../config.js'
const at = Date.parse('2026-10-02T23:30:00+08:00')
const event = {
  title: '读书会',
  service: 'A',
  venue: '一楼',
  question: '书名',
  intro: '分享一本书',
  start: at,
  end: at + 7200000,
  open: at - 60000,
  close: at + 3600000,
  price: 0,
  capacity: 2,
  limit: 2,
  wait: true,
  mode: 'auto',
}
function setup(opts = {}) {
  const q = initial(),
    site = loadSite()
  const write = (op, data = {}, role = 'admin', now = at, owner = 'mine') =>
    change(q, { ...data, op }, owner, site, role, now, 'tester')
  const read = (owner = 'mine', role = 'guest') =>
    snapshot(q, owner, role, site, at)
  const apply = (n = 1, extra = {}) => {
    write(
      'apply',
      {
        name: '陈',
        phone: '1380000000' + n,
        agree: true,
        answer: '城南旧事',
        eventId: 'E0001',
        eventVersion: 1,
        siteVersion: 1,
        request: randomBytes(16).toString('hex'),
        ...extra,
      },
      'guest',
    )
    return q.entries[0]
  }
  write('publish', { ...event, ...opts })
  return { q, write, read, apply, e: q.events[0] }
}
const ref = (t) => ({ id: t.id, version: t.version })
for (const [name, patch] of Object.entries({
  空主题: { title: ' ' },
  错误日期: { close: at },
  负金额: { price: -1 },
  小数分: { price: 0.01 },
  未知分组: { service: 'Z' },
  超限: { limit: 3 },
  空场地: { venue: '' },
  非法审核: { mode: 'bad' },
  非法候补: { wait: 'false' },
  开始晚于结束: { start: at + 7200001 },
}))
  test(name, () => assert.throws(() => setup(patch)))
for (const [name, patch] of Object.entries({
  未授权: { agree: false },
  无效手机: { phone: '123' },
  无效姓名: { name: '' },
  缺少回答: { answer: '' },
  同行超额: { party: ['林', '杨'] },
  重复姓名: { party: ['陈'] },
  活动版本过期: { eventVersion: 0 },
  设置过期: { siteVersion: 0 },
  活动不存在: { eventId: 'E9999' },
}))
  test(name, () => assert.throws(() => setup().apply(1, patch)))
test('去重与隔离', () => {
  const { apply, read, write } = setup(),
    t = apply()
  assert.throws(() => apply())
  assert.equal(read('else').entries.length, 0)
  assert.equal(read(null, 'gate').entries[0].pass, undefined)
  assert.equal(read().entries[0].owner, undefined)
  assert.throws(() => write('cancel', ref(t), 'guest', at, 'else'))
})
test('候补不插队，取消后整组递补', () => {
  const { apply, write, read } = setup(),
    a = apply(),
    b = apply(2, { party: ['王'], wait: true }),
    c = apply(3, { wait: true })
  assert.equal(read().entries[0].position, 2)
  write('cancel', ref(a), 'guest')
  assert(b.pass)
  assert.equal(c.status, 'waiting')
  assert.equal(read().events[0].left, 0)
})
test('余位不足不自动转候补', () => {
  const { apply } = setup()
  apply(1, { party: ['许'] })
  assert.throws(() => apply(2))
})
test('不允许候补时不接受绕过', () => {
  const { apply } = setup({ wait: false })
  apply(1, { party: ['许'] })
  assert.throws(() => apply(2, { wait: true }))
})
test('扩容后按原审核规则递补', () => {
  const { apply, e, write } = setup({ mode: 'team' })
  apply(1, { party: ['林'] })
  const b = apply(2, { wait: true })
  write('expand', { ...ref(e), capacity: 3 })
  assert.equal(b.status, 'pending')
  assert(!b.pass)
  assert.throws(() => write('approve', ref(b), 'B'))
  write('approve', ref(b), 'A')
  assert(b.pass)
})
test('暂停期间保留顺位，恢复后递补', () => {
  const { e, write, apply } = setup(),
    t = apply(1, { party: ['许'] }),
    b = apply(2, { wait: true })
  write('toggle', ref(e))
  write('cancel', ref(t))
  assert(!b.pass)
  write('toggle', ref(e))
  assert(b.pass)
})
test('活动截止边界拒绝报名及递补', () => {
  const { apply, write } = setup(),
    a = apply(1, { party: ['许'] }),
    b = apply(2, { wait: true })
  write('cancel', ref(a), 'guest', event.close)
  assert.equal(b.status, 'waiting')
  assert.throws(() => write('apply', {}, 'guest', event.close))
})
test('收费活动先收款，扫码后销码，跨日签退', () => {
  const { apply, write } = setup({ price: 1250 }),
    t = apply(1, { party: ['江'] }),
    pass = t.pass
  assert.throws(() => write('enter', { ...ref(t), pass }))
  assert.throws(() => write('settle', ref(t), 'gate'))
  write('settle', ref(t))
  assert.equal(t.net, 2500)
  assert.throws(() => write('settle', ref(t)))
  write('enter', { ...ref(t), pass }, 'gate')
  assert.throws(() => write('verify', { pass }))
  write('leave', ref(t), 'gate', event.end + 1)
  assert.equal(t.status, 'departed')
})
test('取消后线下退款，防止重复登记', () => {
  const { apply, write } = setup({ price: 500 }),
    t = apply()
  write('settle', ref(t))
  write('cancel', ref(t))
  write('refund', ref(t))
  assert.equal(t.net, 0)
  assert.throws(() => write('refund', ref(t)))
})
test('过期销码', () => {
  const { q, apply } = setup(),
    t = apply()
  assert(advance(q, event.end))
  assert(!t.pass)
  assert(!advance(q, event.end))
})
test('限制名单撤销报名', () => {
  const { apply, write, read } = setup(),
    t = apply()
  write('block', { phone: t.phone, reason: '内部记录' })
  assert(!t.pass)
  assert(!JSON.stringify(read()).includes('内部记录'))
  assert.throws(() => apply())
})
test('管理员审核与版本控制', () => {
  const { apply, write } = setup({ mode: 'admin' }),
    t = apply(),
    old = ref(t)
  assert.throws(() => write('approve', old, 'A'))
  write('approve', old)
  assert.throws(() => write('revoke', { ...old, reason: '调整' }))
})
test('重复组名', () => {
  const s = loadSite()
  s.services.A = s.services.B
  assert.throws(() => validateSite(s))
})
test('发布权限', () =>
  assert.throws(() => setup().write('publish', event, 'gate')))
test('同一手机号可参加不同活动', () => {
  const { write, apply } = setup()
  apply()
  write('publish', event)
  assert(apply(1, { eventId: 'E0002' }).pass)
})
