<!-- 知华科技（上海如静知华信息科技有限公司） · https://www.zhuatech.cn/ · 商业授权微信 zhuatech / zhuatech2 -->
<script setup>
import QrcodeVue from "qrcode.vue";
const invite = ref(null),
  target = ref("");
function share(e) {
  target.value = location.origin + location.pathname + "#apply/" + e.id;
  invite.value.showModal();
}
import { ref, watch } from "vue";
const props = defineProps({
  s: { type: Object, required: true },
  busy: Boolean,
  message: { type: String, default: "" },
});
const emit = defineEmits(["change"]);
const draft = ref(null),
  limits = ref({});
const fmt = (n) => new Date(n + 28800000).toISOString().slice(0, 16);
const stamp = (v) => Date.parse(v + "+08:00");
function create(e) {
  const now = props.s.now;
  draft.value = {
    title: e?.title || "",
    intro: e?.intro || "",
    venue: e?.venue || props.s.site.address,
    question: e?.question || "",
    service: e?.service || "A",
    mode: e?.mode || "team",
    open: fmt(now),
    close: fmt(now + 86400000),
    start: fmt(now + 86400000),
    end: fmt(now + 93600000),
    capacity: e?.capacity || 30,
    limit: e?.limit || 1,
    wait: e?.wait ?? true,
    price: e ? e.price / 100 : 0,
  };
}
function publish() {
  const data = {
    ...draft.value,
    op: "publish",
    price: Math.round(draft.value.price * 100),
  };
  for (const k of ["open", "close", "start", "end"]) data[k] = stamp(data[k]);
  emit("change", data);
}
watch(
  () => props.message,
  (v) => {
    if (v === "活动已发布") draft.value = null;
  },
);
</script>
<template>
  <form v-if="draft" class="panel stack editor" @submit.prevent="publish">
    <div class="row between">
      <h1>发布活动</h1>
      <button type="button" class="link" @click="draft = null">返回管理</button>
    </div>
    <div class="pair">
      <label
        >活动名称<input required v-model.trim="draft.title" maxlength="48"
      /></label>
      <label
        >活动场地<input required v-model.trim="draft.venue" maxlength="80"
      /></label>
      <label
        >主办组<select v-model="draft.service">
          <option v-for="(v, k) in s.site.services" :key="k" :value="k">
            {{ v }}
          </option>
        </select></label
      >
      <label
        >审核方式<select v-model="draft.mode">
          <option value="team">主办组审核</option>
          <option value="auto">自动确认</option>
          <option value="admin">管理员审核</option>
        </select></label
      >
    </div>
    <label
      >活动简介<input required maxlength="240" v-model.trim="draft.intro"
    /></label>
    <label
      >报名问题<input
        placeholder="选填，设置后报名人须回答"
        maxlength="32"
        v-model.trim="draft.question"
    /></label>
    <h2>时间与名额（北京时间）</h2>
    <div class="pair">
      <label
        v-for="(v, k) in {
          open: '开放报名',
          close: '截止报名',
          start: '活动开始',
          end: '活动结束',
        }"
        :key="k"
        >{{ v }}<input required type="datetime-local" v-model="draft[k]"
      /></label>
      <label
        >活动名额<input
          type="number"
          min="1"
          max="9999"
          required
          v-model.number="draft.capacity"
      /></label>
      <label
        >每单人数上限<input
          type="number"
          min="1"
          :max="Math.min(10, draft.capacity)"
          required
          v-model.number="draft.limit"
      /></label>
      <label
        >每人费用（元）<input
          type="number"
          min="0"
          max="99999"
          step="0.01"
          required
          v-model.number="draft.price"
      /></label>
      <label class="row"
        ><input type="checkbox" v-model="draft.wait" />满额后接受候补</label
      >
    </div>
    <div class="row between">
      <span class="muted">发布后仅可暂停报名或增加名额</span
      ><button class="primary" :disabled="busy">确认发布</button>
    </div>
  </form>
  <section v-else class="stack">
    <div class="row between">
      <h1>活动管理</h1>
      <button class="primary" @click="create()">新建活动</button>
    </div>
    <article class="panel stack" v-for="e in s.events" :key="e.id">
      <div class="row between">
        <h2>{{ e.id }}　{{ e.title }}</h2>
        <a :href="'#apply/' + e.id">报名页 ›</a>
      </div>
      <p>
        {{ fmt(e.start).replace("T", " ") }} 至
        {{ fmt(e.end).replace("T", " ") }}　{{ e.venue }}　{{
          e.price ? "¥" + (e.price / 100).toFixed(2) + " / 人" : "免费"
        }}
      </p>
      <div class="row">
        <b>占用 {{ e.capacity - e.left }} / {{ e.capacity }} 位</b
        ><span>候补 {{ e.waiting }} 组</span><span>签到 {{ e.checked }} 人</span
        ><span>{{
          e.close <= s.now
            ? "已截止"
            : e.paused
              ? "已暂停"
              : e.active
                ? "报名中"
                : "未开放"
        }}</span>
      </div>
      <div class="row">
        <button @click="share(e)">报名二维码</button
        ><button @click="create(e)">复制新建</button>
        <template v-if="e.close > s.now">
          <button
            :disabled="busy"
            @click="
              emit('change', { op: 'toggle', id: e.id, version: e.version })
            "
          >
            {{ e.paused ? "恢复报名" : "暂停报名" }}
          </button>
          <input
            aria-label="新名额上限"
            type="number"
            :min="e.capacity + 1"
            max="9999"
            v-model.number="limits[e.id]"
            placeholder="新名额上限"
          />
          <button
            :disabled="busy || !(limits[e.id] > e.capacity)"
            @click="
              emit('change', {
                op: 'expand',
                id: e.id,
                version: e.version,
                capacity: limits[e.id],
              })
            "
          >
            增加名额
          </button></template
        >
      </div>
    </article>
    <p v-if="!s.events.length" class="empty">尚未发布活动</p>
    <dialog ref="invite" aria-label="报名二维码">
      <div class="stack">
        <div class="row between">
          <h2>报名二维码</h2>
          <button class="link" @click="invite.close()">关闭</button>
        </div>
        <div class="qr">
          <QrcodeVue :value="target" :size="216" level="M" :margin="4" /><a
            :href="target"
            >{{ target }}</a
          >
        </div>
      </div>
    </dialog>
  </section>
</template>
