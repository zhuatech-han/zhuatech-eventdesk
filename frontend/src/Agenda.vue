<!-- 知华科技（上海如静知华信息科技有限公司） · https://www.zhuatech.cn/ · 商业授权微信 zhuatech / zhuatech2 -->
<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from "vue";
import QrcodeVue from "qrcode.vue";
import jsQR from "jsqr";
import Organizer from "./Organizer.vue";
const s = ref(),
  me = ref(),
  busy = ref(false),
  error = ref(""),
  msg = ref(""),
  query = ref(""),
  dayFilter = ref(""),
  filter = ref(""),
  pass = ref(""),
  login = ref(""),
  password = ref(""),
  dialog = ref(),
  op = ref(""),
  f = ref({}),
  current = ref(),
  route = ref("apply");

const phases = {
  waiting: "候补中",
  pending: "待审核",
  approved: "待签到",
  inside: "在场",
  departed: "已离场",
  rejected: "已驳回",
  revoked: "已撤销",
  cancelled: "已取消",
  expired: "已过期",
};
const actions = {
  apply: "提交报名",
  counter: "代登记",
  cancel: "取消报名",
  settle: "登记收款",
  refund: "登记退款",
  approve: "通过",
  reject: "驳回",
  revoke: "撤销入场",
  enter: "确认入场",
  leave: "登记离场",
  block: "限制报名",
  unblock: "解除限制",
};

const when = (n) =>
  new Date(n + 28800000).toISOString().slice(0, 16).replace("T", " ");
const hour = (n) => when(n).slice(-5);

const range = (t) =>
  hour(t.start) +
  " – " +
  (when(t.end).slice(0, 10) === when(t.start).slice(0, 10)
    ? hour(t.end)
    : when(t.end));
const money = (c) => "¥" + (c / 100).toFixed(2);
const cost = (t) =>
  !t.due
    ? "免费"
    : (t.refunded
        ? "已退款"
        : t.net
          ? ["expired", "cancelled", "revoked"].includes(t.status)
            ? "待退款"
            : "已收款"
          : ["expired", "cancelled", "revoked", "rejected"].includes(t.status)
            ? "未收款"
            : "线下缴费") +
      " " +
      money(t.due);
const draft = ref({}),
  activeId = ref(""),
  eventFilter = ref(""),
  category = ref("");
const staff = computed(() =>
  ["desk", "blocks", "counter", "manage"].includes(route.value),
);
const selected = computed(() =>
  s.value?.events.find((x) => x.id === activeId.value),
);
const catalog = computed(() =>
  s.value.events
    .filter(
      (x) =>
        x.end > s.value.now &&
        (!category.value || category.value === x.service) &&
        [x.title, x.venue, x.intro]
          .join(" ")
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
    )
    .sort((a, b) => a.start - b.start),
);
const people = computed(() => [draft.value.name, ...(draft.value.party || [])]);
const queued = computed(
  () =>
    selected.value &&
    (selected.value.waiting > 0 || selected.value.left < people.value.length),
);
function reset() {
  draft.value = {
    name: "",
    company: "",
    phone: "",
    answer: "",
    party: [],
    agree: false,
    request: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join(""),
  };
}
function availability(e) {
  if (s.value.now >= e.close) return "已截止";
  if (e.paused) return "暂停报名";
  if (s.value.now < e.open) return "即将开放";
  if (!e.left || e.waiting) return e.wait ? "可候补" : "已满";
  return "余 " + e.left + " 位";
}
async function manage(data) {
  await run(async () => {
    s.value = await api("change", data);
    msg.value = data.op === "publish" ? "活动已发布" : "已更新";
  });
}
const all = computed(() =>
  s.value.entries.filter((t) => (staff.value ? t.managed : t.mine)),
);
const rows = computed(() =>
  all.value.filter(
    (t) =>
      (!eventFilter.value || eventFilter.value === t.eventId) &&
      (!dayFilter.value || t.day === dayFilter.value) &&
      [
        t.name,
        t.company,
        t.host,
        t.code,
        t.phone,
        t.title,
        t.eventId,
        ...t.party,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.value.trim().toLowerCase()),
  ),
);
const list = computed(() =>
  rows.value.filter((t) => !filter.value || filter.value === t.status),
);
const present = computed(() =>
  all.value
    .filter((t) => t.status === "inside")
    .reduce((a, t) => a + t.size, 0),
);
const mask = (v) => v.slice(0, 3) + "****" + v.slice(-4);
function nav() {
  dialog.value?.close();
  const [k, key] = location.hash.slice(1).split("/");
  activeId.value = key || "";
  eventFilter.value = category.value = "";
  route.value = ["desk", "manage", "mine", "blocks", "counter"].includes(k)
    ? k
    : "apply";
  query.value =
    filter.value =
    dayFilter.value =
    pass.value =
    error.value =
    msg.value =
      "";
  current.value = null;
  f.value = {};
  reset();
  window.scrollTo(0, 0);
}
let seq = 0,
  timer;
async function api(path, data) {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Queue": "1" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const v = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      v.error ||
        (r.status === 429 ? "操作频繁，请稍后重试" : "请求未完成，请刷新重试"),
    );
  return v;
}
async function sync() {
  const token = ++seq;
  const data = await api("state");
  if (token !== seq) return;
  if (!me.value || data.signedIn !== (me.value.login !== "guest")) {
    const user = await api("me");
    if (token !== seq) return;
    me.value = user;
    if (!data.signedIn && staff.value) {
      reset();
      pass.value = "";
      dialog.value?.close();
      current.value = null;
      f.value = {};
    }
  }
  if (
    s.value &&
    s.value.site.version !== data.site.version &&
    ["apply", "counter"].includes(route.value)
  ) {
    draft.value.agree = false;
    msg.value = "会务设置已更新，请核对报名资料";
  }
  s.value = data;
  if (!draft.value.request) reset();
}
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  error.value = msg.value = "";
  seq++;
  try {
    await fn();
  } catch (e) {
    error.value = e.message;
    await sync().catch(() => {});
  } finally {
    busy.value = false;
  }
}
async function sign(out = false) {
  await run(async () => {
    await api(
      out ? "logout" : "login",
      out ? {} : { login: login.value, password: password.value },
    );
    password.value = "";
    me.value = null;
    reset();
    pass.value = "";
    await sync();
  });
}
onMounted(() => {
  nav();
  window.addEventListener("hashchange", nav);
  run(sync);
  timer = setInterval(() => {
    if (!busy.value && !document.hidden)
      sync().catch(() => {
        error.value = "连接中断，请刷新";
      });
  }, 6000);
});
onUnmounted(() => {
  clearInterval(timer);
  window.removeEventListener("hashchange", nav);
});

async function submit() {
  await run(async () => {
    const counter = route.value === "counter";
    s.value = await api("change", {
      ...draft.value,
      eventId: selected.value.id,
      eventVersion: selected.value.version,
      wait: !!queued.value,
      op: counter ? "counter" : "apply",
      siteVersion: s.value.site.version,
    });
    reset();
    location.hash = counter ? "desk" : "mine";
  });
}
async function show(action, t = {}) {
  error.value = msg.value = "";
  op.value = action;
  current.value = t;
  f.value = {
    op: action,
    id: t.id,
    version: t.version,
    reason: "",
    phone: t.phone || "",

    siteVersion: s.value.site.version,
    checked: t.source === "现场",
  };
  if (action === "enter") f.value.pass = pass.value;
  await nextTick();
  dialog.value.showModal();
}
function verify() {
  return run(async () => {
    const data = await api("change", { op: "verify", pass: pass.value });
    s.value = data;
    await show(
      "enter",
      data.entries.find((v) => v.code === data.match),
    );
  });
}
async function scan(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  pass.value = "";
  try {
    const pic = await createImageBitmap(file);
    const canvas = document.createElement("canvas"),
      ratio = Math.min(1, 1600 / Math.max(pic.width, pic.height));
    canvas.width = pic.width * ratio;
    canvas.height = pic.height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(pic, 0, 0, canvas.width, canvas.height);
    pic.close();
    const result = jsQR(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      canvas.width,
      canvas.height,
    );
    if (!/^[A-F0-9]{12}$/.test(result?.data)) throw Error();
    pass.value = result.data;
  } catch {
    error.value = "未识别报名码，请重新拍摄或手动输入";
    return;
  }
  await verify();
}
async function save() {
  await run(async () => {
    const data = { ...f.value };
    s.value = await api("change", data);
    dialog.value.close();
    filter.value = query.value = pass.value = "";
    msg.value = {
      approve: "已通过",
      enter: "已登记入场",
      leave: "已登记离场",
      block: "已限制报名",
      unblock: "已解除限制",
      reject: "已驳回",
      revoke: "已撤销入场",
      cancel: "已取消报名",
      settle: "收款已登记",
      refund: "退款已登记",
    }[data.op];
  });
}
const navigationOpen = ref(false);
</script>
<template>
  <header @keydown.esc="navigationOpen = false" @click="navigationOpen = false">
    <div class="wrap row">
      <button
        class="menu-toggle"
        aria-controls="product-menu"
        aria-label="导航菜单"
        :aria-expanded="navigationOpen"
        @click.stop="navigationOpen = !navigationOpen"
      >
        <i class="next-icon next-icon-menu next-medium" aria-hidden="true"></i>
      </button>
      <a href="#apply" class="brand row"
        ><img :src="'/brand/logo.jpg'" alt="" />知华科技</a
      ><b>活动报名</b>
      <nav id="product-menu" class="row" :class="{ open: navigationOpen }">
        <a
          v-for="(label, k) in {
            apply: '活动列表',
            mine: '我的报名',
            desk: '签到工作台',
          }"
          :key="k"
          :href="'#' + k"
          :class="{ chosen: route === k }"
          >{{ label }}</a
        >
        <a
          v-if="s?.admin"
          href="#manage"
          :class="{ chosen: route === 'manage' }"
          >活动管理</a
        ><a
          v-if="s?.admin"
          href="#blocks"
          :class="{ chosen: route === 'blocks' }"
          >限制名单</a
        >
        <a v-if="me?.menus.length" href="/admin.html">运营管理</a
        ><button v-if="s?.signedIn" class="link" @click="sign(true)">
          退出
        </button>
      </nav>
    </div>
    <div v-if="navigationOpen" class="menu-shade"></div>
  </header>
  <main class="wrap">
    <div
      v-if="
        error &&
        !dialog?.open &&
        (!selected || !['apply', 'counter'].includes(route))
      "
      role="alert"
    >
      {{ error }} <button class="link" @click="run(sync)">刷新</button>
    </div>
    <p v-if="msg" role="status">{{ msg }}</p>
    <template v-if="s">
      <form
        v-if="staff && !s.signedIn"
        class="sign stack"
        @submit.prevent="sign()"
      >
        <h1>员工登录</h1>
        <label
          >账号<input
            v-model.trim="login"
            autocomplete="username"
            required /></label
        ><label
          >密码<input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
        /></label>
        <button class="primary" :disabled="busy">登录</button>
      </form>
      <p
        v-else-if="
          staff &&
          ((!s.review && !s.gate) ||
            (['blocks', 'manage'].includes(route) && !s.admin) ||
            (route === 'counter' && !s.gate))
        "
      >
        暂无此操作权限
        <a v-if="me?.menus.length" href="/admin.html">运营管理</a>
      </p>

      <Organizer
        v-else-if="route === 'manage'"
        :s="s"
        :busy="busy"
        :message="msg"
        @change="manage"
      />
      <section
        v-else-if="['apply', 'counter'].includes(route) && !selected"
        class="stack"
      >
        <div class="row between">
          <div>
            <h1>{{ staff ? "现场代报名" : s.site.name }}</h1>
            <p class="muted">{{ s.site.address }}　{{ s.site.phone }}</p>
          </div>
          <div class="row">
            <input
              type="search"
              v-model="query"
              placeholder="搜索活动或场地"
              aria-label="搜索活动"
            /><select aria-label="主办组" v-model="category">
              <option value="">全部主办组</option>
              <option v-for="(v, k) in s.site.services" :key="k" :value="k">
                {{ v }}
              </option>
            </select>
          </div>
        </div>
        <div class="panel program">
          <a
            v-for="e in catalog"
            :key="e.id"
            :href="'#' + route + '/' + e.id"
            class="session"
          >
            <div class="calendar">
              <span>{{ when(e.start).slice(5, 7) }} 月</span
              ><b>{{ when(e.start).slice(8, 10) }}</b
              ><small
                >周{{
                  "日一二三四五六"[new Date(e.start + 28800000).getUTCDay()]
                }}</small
              >
            </div>
            <div>
              <small>{{ s.site.services[e.service] }}　·　{{ e.id }}</small>
              <h2>{{ e.title }}</h2>
              <p>{{ range(e) }}　{{ e.venue }}</p>
              <small>{{ e.intro }}</small>
            </div>
            <div class="capacity">
              <b>{{ availability(e) }}</b
              ><progress
                :value="e.capacity - e.left"
                :max="e.capacity"
                aria-label="已占名额"
              ></progress
              ><small
                >{{ e.price ? money(e.price) + " / 人" : "免费" }} · 共
                {{ e.capacity }} 位</small
              >
            </div>
            <span class="go"
              >{{
                e.active && (e.left || e.wait) ? "立即报名" : "活动详情"
              }}
              ›</span
            ></a
          >
          <p v-if="!catalog.length" class="empty">
            暂无符合条件的活动 <a v-if="s.admin" href="#manage">发布活动</a>
          </p>
        </div>
      </section>
      <section v-else-if="['apply', 'counter'].includes(route)" class="booking">
        <aside>
          <div class="agenda">
            <small
              >{{ selected.id }}　{{ s.site.services[selected.service] }}</small
            >
            <h1>{{ selected.title }}</h1>
            <p>
              {{ when(selected.start).slice(0, 10) }}　{{ range(selected) }}
            </p>
            <p>{{ selected.venue }}</p>
          </div>
          <div class="aside-info">
            <b>{{ selected.intro }}</b>
            <p>报名时间（北京时间）</p>
            {{ when(selected.open) }} 至 {{ when(selected.close) }}
            <p>
              联系人　{{ s.site.hosts[selected.service] }} {{ s.site.phone }}
            </p>
            <p>{{ s.site.notice }}</p>
          </div>
        </aside>
        <form class="application stack" @submit.prevent="submit">
          <div class="row between">
            <h1>{{ staff ? "现场代报名" : "活动报名" }}</h1>
            <a :href="'#' + route">返回列表</a>
          </div>
          <div class="row between">
            <b class="blue"
              >{{ availability(selected) }} · 限 {{ selected.limit }} 人</b
            ><span
              >{{
                selected.price
                  ? money(selected.price) + " / 人，线下缴费"
                  : "免费"
              }}
              · {{ selected.mode === "auto" ? "自动确认" : "需审核" }}</span
            >
          </div>
          <template v-if="selected.active && (selected.left || selected.wait)">
            <h2>报名人信息</h2>
            <div class="pair">
              <label
                >姓名<input
                  v-model.trim="draft.name"
                  required
                  maxlength="20"
                  autocomplete="name"
                  placeholder="报名人姓名"
              /></label>
              <label
                >手机号<input
                  v-model.trim="draft.phone"
                  type="tel"
                  required
                  pattern="1[3-9][0-9]{9}"
                  autocomplete="tel"
                  placeholder="11 位手机号"
              /></label>
              <label
                >报名单位<input
                  v-model.trim="draft.company"
                  :required="s.site.companyRequired"
                  maxlength="50"
                  :placeholder="s.site.companyRequired ? '请输入单位' : '选填'"
              /></label>
              <label v-if="selected.question"
                >{{ selected.question
                }}<input v-model.trim="draft.answer" required maxlength="80"
              /></label>
            </div>
            <div v-if="selected.limit > 1">
              <div v-for="(v, i) in draft.party" :key="i" class="row companion">
                <input
                  v-model.trim="draft.party[i]"
                  :aria-label="'同行人' + (i + 1)"
                  :placeholder="'同行人 ' + (i + 1) + ' 姓名'"
                  required
                  maxlength="20"
                /><button
                  type="button"
                  class="link"
                  @click="draft.party.splice(i, 1)"
                >
                  移除
                </button>
              </div>
              <button
                v-if="draft.party.length < selected.limit - 1"
                class="link"
                type="button"
                @click="draft.party.push('')"
              >
                ＋ 添加同行人
              </button>
            </div>
            <label v-if="!staff" class="consent"
              ><input v-model="draft.agree" type="checkbox" required />
              同意将本人及已获授权的同行人信息用于报名和签到</label
            >
            <div class="row between">
              <span
                >{{ people.length }} 人　{{
                  selected.price
                    ? "合计 " + money(selected.price * people.length)
                    : "免费"
                }}</span
              >
              <button
                class="primary"
                :disabled="busy || (queued && !selected.wait)"
              >
                {{
                  queued
                    ? selected.wait
                      ? "加入候补"
                      : "余位不足"
                    : "提交报名"
                }}
              </button>
            </div>
            <p v-if="queued && selected.wait" class="muted">
              候补 {{ selected.waiting }} 组，截止前按顺序整组递补
            </p></template
          >
          <p v-if="error" role="alert">{{ error }}</p>
        </form>
      </section>
      <section v-else-if="route === 'blocks'" class="panel stack">
        <div class="row between">
          <h1>限制名单</h1>
          <button class="primary" @click="show('block')">添加限制</button>
        </div>
        <div v-for="x in s.blocks" :key="x.id" class="row record">
          <b>{{ x.phone }}</b
          ><span>{{ x.reason }}</span
          ><span>{{ when(x.at) }} · {{ x.operator }}</span
          ><button @click="show('unblock', x)">解除限制</button>
        </div>
        <p v-if="!s.blocks.length" class="empty">暂无限制记录</p>
      </section>

      <template v-else>
        <div class="row between heading">
          <h1>{{ staff ? "签到工作台" : "我的报名" }}</h1>
          <div class="row">
            <button class="link" :disabled="busy" @click="run(sync)">
              刷新</button
            ><a v-if="staff && s.gate" class="primary" href="#counter"
              >现场代报名</a
            ><a v-else-if="!staff" href="#apply">新建报名</a>
          </div>
        </div>
        <form v-if="staff && s.gate" class="check row" @submit.prevent="verify">
          <div>
            <b>签到核验</b><small>全部在场 {{ present }} 人</small>
          </div>
          <input
            v-model.trim="pass"
            aria-label="报名码"
            autocomplete="off"
            placeholder="扫描或输入 12 位报名码"
            required
            maxlength="12"
          />
          <button class="primary" :disabled="busy">核验</button>
          <label class="file"
            >拍照识码<input
              type="file"
              accept="image/*"
              capture="environment"
              @change="scan"
          /></label>
        </form>
        <div v-if="staff" class="tools row">
          <input
            v-model="query"
            type="search"
            aria-label="搜索报名人"
            placeholder="姓名、手机、活动、报名号"
          /><input
            v-model="dayFilter"
            type="date"
            aria-label="活动日期"
          /><select aria-label="按活动筛选" v-model="eventFilter">
            <option value="">全部活动</option>
            <option v-for="e in s.events" :key="e.id" :value="e.id">
              {{ e.id }} · {{ e.title }}
            </option></select
          ><button
            class="link"
            @click="query = eventFilter = dayFilter = filter = ''"
          >
            重置
          </button>
        </div>
        <div v-if="staff" class="tabs row">
          <button
            v-for="(v, k) in { '': '全部', ...phases }"
            :key="k"
            :class="{ chosen: k === filter }"
            @click="filter = k"
          >
            {{ v }} {{ rows.filter((t) => !k || t.status === k).length }}
          </button>
        </div>
        <div :class="staff ? 'records' : 'passes'">
          <article
            v-for="t in list"
            :key="t.id"
            :data-code="t.code"
            :class="staff ? 'record' : 'ticket'"
          >
            <div class="top row">
              <b>{{ t.code }}</b
              ><span :class="['state', t.status]">{{ phases[t.status] }}</span
              ><span v-if="staff" class="muted">{{ t.source }}</span>
            </div>
            <p v-if="t.promoted" class="good">已递补</p>
            <p v-if="t.position">候补第 {{ t.position }} 组</p>
            <div v-if="!staff && t.pass" class="qr">
              <QrcodeVue :value="t.pass" :size="172" level="M" :margin="4" />
              <strong>{{ t.pass }}</strong>
              <p>{{ t.venue }}</p>
              <small>{{ s.site.notice }}</small>
            </div>
            <div class="details">
              <div>
                <h2>
                  {{ t.name }} <span>{{ t.size }} 人</span>
                </h2>
                <p>
                  {{ staff ? t.phone : mask(t.phone) }}
                </p>
                <p v-if="t.due" class="fee">{{ cost(t) }}</p>
                <p v-if="t.party.length">同行　{{ t.party.join("、") }}</p>
              </div>
              <div>
                <b>{{ t.day }}　{{ range(t) }}</b>
                <p>{{ t.eventId }} · {{ t.title }}</p>
                <p>{{ t.venue }}</p>
                <p v-if="t.company">单位　{{ t.company }}</p>
                <p v-if="t.question">{{ t.question }}　{{ t.answer }}</p>
              </div>
              <div v-if="t.reviewed || t.arrived || t.reason" class="times">
                <p v-if="t.reviewed">
                  审核 {{ when(t.reviewed).slice(5) }} {{ t.approver }}
                </p>
                <p v-if="t.arrived">
                  入场 {{ when(t.arrived).slice(5) }} {{ t.entryBy }}
                </p>
                <p v-if="t.departed">
                  离场 {{ when(t.departed).slice(5) }} {{ t.exitBy }}
                </p>
                <p v-if="t.reason" class="warn">{{ t.reason }}</p>
                <p v-if="t.status === 'inside' && s.now >= t.end" class="warn">
                  超时在场
                </p>
              </div>
              <div v-if="staff" class="row controls">
                <button
                  v-if="s.admin && t.due && !t.net && t.status === 'approved'"
                  @click="show('settle', t)"
                >
                  登记收款
                </button>
                <button
                  v-if="
                    s.admin &&
                    t.net &&
                    ['expired', 'cancelled', 'revoked'].includes(t.status)
                  "
                  @click="show('refund', t)"
                >
                  登记退款
                </button>
                <template v-if="t.reviewable && t.status === 'pending'"
                  ><button class="primary" @click="show('approve', t)">
                    通过</button
                  ><button @click="show('reject', t)">驳回</button></template
                >
                <button
                  v-if="t.reviewable && t.status === 'approved'"
                  @click="show('revoke', t)"
                >
                  撤销入场
                </button>
                <button
                  v-if="
                    s.gate && t.status === 'approved' && t.source === '现场'
                  "
                  class="primary"
                  :disabled="t.start > s.now"
                  @click="show('enter', t)"
                >
                  核对入场
                </button>
                <button
                  v-if="s.gate && t.status === 'inside'"
                  class="primary"
                  @click="show('leave', t)"
                >
                  登记离场
                </button>
              </div>
            </div>
            <div
              v-if="
                !staff && ['waiting', 'pending', 'approved'].includes(t.status)
              "
              class="row bottom"
            >
              <button class="link" @click="show('cancel', t)">取消报名</button>
            </div>
          </article>
        </div>
        <p v-if="!list.length" class="empty">
          {{ staff ? "暂无符合条件的报名人" : "暂无报名" }}
          <a v-if="!staff" href="#apply">活动列表</a>
        </p></template
      >
    </template>
  </main>
  <dialog
    ref="dialog"
    aria-labelledby="action-title"
    @close="
      error = '';
      current = null;
      f = {};
      pass = '';
    "
  >
    <form v-if="current && s" class="stack" @submit.prevent="save">
      <div class="row between">
        <h2 id="action-title">
          {{
            op === "enter"
              ? current.source === "现场"
                ? "核对报名人"
                : "报名码有效"
              : actions[op]
          }}
        </h2>
        <button type="button" class="link" @click="dialog.close()">关闭</button>
      </div>
      <div v-if="current.code" class="summary">
        <h2>{{ current.name }} · {{ current.size }} 人</h2>
        <p>
          {{ current.code }}　{{ staff ? current.phone : mask(current.phone) }}
        </p>
        <p>{{ current.day }}　{{ range(current) }}</p>
        <p>{{ current.title }} · {{ current.venue }}</p>
        <p v-if="current.company">{{ current.company }}</p>
        <p v-if="current.question">
          {{ current.question }}　{{ current.answer }}
        </p>
        <p v-if="current.party.length">同行　{{ current.party.join("、") }}</p>
        <p v-if="current.due">{{ cost(current) }}</p>
      </div>
      <p v-if="['settle', 'refund'].includes(op)" class="warn">
        请确认已在线下完成{{
          op === "settle" ? "收款" : "退款"
        }}，系统仅记录金额
      </p>
      <p v-if="op === 'enter' && current.due !== current.net" class="warn">
        请先由管理员登记收款
      </p>
      <template v-if="op === 'block'"
        ><label
          >限制手机号<input
            v-model.trim="f.phone"
            required
            pattern="1[3-9][0-9]{9}"
        /></label>
        <p class="warn">该手机号候补、待审、待签到的报名将被撤销</p></template
      >
      <p v-if="op === 'unblock'">{{ current.phone }}　{{ current.reason }}</p>
      <label v-if="['reject', 'revoke', 'block'].includes(op)"
        >{{ op === "block" ? "内部原因" : "告知报名人的原因"
        }}<input v-model.trim="f.reason" maxlength="80" required
      /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button
        class="primary"
        :disabled="busy || (op === 'enter' && current.due !== current.net)"
      >
        {{ op === "enter" ? "确认入场" : "确认" + actions[op] }}
      </button>
    </form>
  </dialog>
</template>
