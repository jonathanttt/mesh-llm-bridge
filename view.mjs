import { lookup, prepare, verify } from "./bridge.mjs";
import { exampleSplit, makeLock, configToml } from "./topology.mjs";
import { entry, modelName, offers, fixtureReply } from "./fixtures.mjs";
import { createBridgeWalk } from "./walk.mjs";

const lab = document.querySelector("#lab");
lab.innerHTML = `
<style>
#lab .mb-badge{border-radius:16px;font-size:12px;font-weight:600;padding:4px 10px;background:var(--soft);color:var(--muted)}
#lab .mb-track{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#lab .mb-step{background:var(--soft);color:var(--muted);padding:13px 12px;border-radius:8px;display:grid;gap:5px}
#lab [data-state=ok]{background:#132e2b;color:var(--green)}
#lab [data-state=bad]{background:#35261e;color:var(--orange)}
#lab .mb-step span{font-size:12px}
#lab .mb-step b{font-size:16px}
#lab .mb-call{margin:0;background:#0b121a;border-radius:8px;font:13px/1.85 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;padding:14px}
#lab .mb-agents,#lab .mb-faults{display:grid;gap:8px}
#lab .mb-agents button{display:flex;align-items:center;justify-content:space-between;gap:4px}
#lab .mb-agents span{font-weight:400;font-size:13px}
#lab .mb-faults{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
#lab .mb-faults button{padding:9px 4px}
#lab .mb-faults button:first-child{grid-column:1 / -1}
#lab .mb-result{font-size:clamp(22px,3vw,30px);color:var(--green)}
#lab .mb-head{display:grid;gap:7px}
#lab .mb-orange{color:var(--orange)}
@media(max-width:500px){
 #lab .mb-step{padding:10px 5px}
 #lab .mb-step b{font-size:13px}
 #lab .mb-step span{font-size:11px}
 #lab .mb-track{gap:4px}
}
</style>
<div class="workspace">
  <div class="stack panel">
    <div class="mb-head">
      <div class="row"><span class="eyebrow">Mesh-LLM　/　指定服務節點</span><span id="mb-count" class="mb-badge"></span></div>
      <div class="metric mb-result" id="mb-result" aria-live="polite"></div>
    </div>
    <div class="mb-track">
      <div class="mb-step" id="mb-step0"><span>01　查目錄</span><b></b></div>
      <div class="mb-step" id="mb-step1"><span>02　送請求</span><b></b></div>
      <div class="mb-step" id="mb-step2"><span>03　驗回覆</span><b></b></div>
    </div>
    <div class="tip" id="mb-why"></div>
    <h3>HTTP 收發預覽</h3>
    <pre id="mb-wire" class="mb-call"></pre>
    <div class="muted">瀏覽器只重播合成資料。完整 64 位十六進位 ID 用來指定接單節點，不會指定 GPU 或分配模型層。要連本機 API 請使用 GitHub 中的 CLI。</div>
  </div>
  <div class="panel stack">
    <h2>指定 Provider</h2>
    <div class="mb-agents" aria-label="選擇節點" role="group">
      <button id="mb-a">節點 A <span>可用</span></button>
      <button id="mb-b">節點 B <span>需要外掛</span></button>
      <button id="mb-c">節點 C <span>未上線</span></button>
    </div>
    <h3>模擬送出後的狀況</h3>
    <div class="mb-faults" role="group" aria-label="模擬情境">
      <button id="mb-ok">正常回覆</button>
      <button id="mb-gone">臨時下線</button>
      <button id="mb-wrong">節點不符</button>
      <button id="mb-missing">缺少標頭</button>
      <button id="mb-empty">空白回覆</button>
    </div>
    <p id="mb-hint" class="muted"></p>
  </div>
</div>`;

const byId = (id) => lab.querySelector("#mb-" + id);
const agents = ["a", "b", "c"];
const cases = ["ok", "gone", "wrong", "missing", "empty"];
let agent = "a",
  scenario = "ok";
const explain = createBridgeWalk(id => {
  if (id === "split") return showSplit(true);
  agent = agents.includes(id) ? id : "a";
  scenario = cases.includes(id) ? id : "ok";
  render();
});
const feedback = {
  ok: [
    "接受回覆",
    "HTTP 200、回覆節點 ID 相符，且有非空的助理訊息。標頭只能核對服務端的宣告，無法證明哪張 GPU 實際執行。",
  ],
  GATED: [
    "拒絕派送",
    "節點 B 需要外掛授權。這個實驗不處理授權或付款，也不會把請求轉交節點 A。",
  ],
  UNAVAILABLE: ["拒絕派送", "目錄顯示節點 C 目前無法服務。請求停在目錄檢查。"],
  HTTP_409: [
    "節點臨時下線",
    "查詢時可用，送出後卻發生衝突。即使回覆標頭仍列出節點 A，也不能視為成功。",
  ],
  PROVIDER_MISMATCH: [
    "無法核對節點",
    "回覆中的 x-mesh-served-by 缺失或與指定 ID 不同。即使 HTTP 200，仍拒收內容。",
  ],
  INVALID_COMPLETION: [
    "缺少有效回覆",
    "HTTP 200 且服務節點相符，但 choices 是空陣列。請求不算成功。",
  ],
};
function render() {
  const target = offers[agents.indexOf(agent)].provider_id;
  let request,
    reply,
    outcome = "ok";
  const lines = [
    "GET " + lookup(modelName, target),
    "→ 200   provider " + agent.toUpperCase(),
  ];
  try {
    request = prepare(entry, modelName, target);
    reply = fixtureReply(scenario);
    lines.push(
      "",
      "POST " + request.path,
      "x-mesh-target: " + request.headers["x-mesh-target"],
      "model: " + modelName,
      "",
      "← HTTP " + reply.status,
      "x-mesh-served-by: " + (reply.servedBy ?? "（無）"),
    );
    if (reply.status === 200) lines.push("choices: " + reply.body.choices.length);
    verify(request, reply);
  } catch (error) {
    outcome = error.message;
  }
  const ok = outcome === "ok";
  const state = (i, label, status) => {
    const el = byId("step" + i);
    el.dataset.state = status;
    el.querySelector("b").textContent = label;
  };
  state(
    0,
    request ? "可用" : outcome === "GATED" ? "需授權" : "未上線",
    request ? "ok" : "bad",
  );
  state(
    1,
    request ? "HTTP " + reply.status : "未送出",
    request ? (reply.status === 200 ? "ok" : "bad") : "skip",
  );
  state(
    2,
    ok ? "核對通過" : reply?.status === 200 ? "拒收" : "未執行",
    ok ? "ok" : reply?.status === 200 ? "bad" : "skip",
  );
  byId("count").textContent = "推論請求 " + (request ? 1 : 0) + " 次 · 重試 0 次";
  byId("wire").textContent = lines.join("\n");
  byId("result").textContent = feedback[outcome][0];
  byId("result").classList.toggle("mb-orange", !ok);
  byId("why").textContent = feedback[outcome][1];
  byId("why").dataset.state = ok ? "ok" : "bad";
  byId("hint").textContent = request
    ? "試著讓節點在查詢後下線，觀察固定目標時為何不會自動改派。"
    : "切回節點 A 才能模擬送出後的情況。";
  for (const name of agents) byId(name).setAttribute("aria-pressed", name === agent);
  for (const name of cases) {
    byId(name).disabled = !request;
    byId(name).setAttribute("aria-pressed", !!request && name === scenario);
  }
  explain({agent,scenario,request,reply,outcome});
}
for (const name of agents)
  byId(name).onclick = () => {
    agent = name;
    scenario = "ok";
    render();
  };
for (const name of cases)
  byId(name).onclick = () => {
    scenario = name;
    render();
  };
render();

// Deployment planning is separate from targeting an already serving provider.
lab.insertAdjacentHTML(
  "beforeend",
  `
<section class="panel stack" style="margin-top:20px">
  <div class="row"><div class="mb-head">
    <div class="eyebrow">Split topology lock　/　部署前設定</div>
    <h2>兩台主機如何分配 32 層模型？</h2>
  </div><div class="row"><button id="mb-config">下載設定 TOML</button><button id="mb-download" class="primary">下載分層 JSON</button></div></div>
  <label>各層只分配一次 · 第 <output id="mb-count-left" for="mb-cut"></output> 層起交給第二台
    <input type="range" min="1" max="31" value="12" id="mb-cut">
  </label>
  <div>
    <div id="mb-strip" aria-hidden="true" style="display:grid;grid-template-columns:repeat(32,minmax(0,1fr));gap:2px"></div>
    <div class="row" aria-live="polite" style="margin-top:8px">
      <b id="mb-left" style="color:var(--green)"></b><b id="mb-right" style="color:var(--blue)"></b>
    </div>
  </div>
  <details><summary>檢視 JSON 與 layer_start / layer_end</summary><pre id="mb-json" class="mb-call"></pre></details>
  <details><summary>檢視同一份切層的 TOML 設定</summary><pre id="mb-toml" class="mb-call"></pre></details>
  <div class="muted">從第 0 層開始，範圍包含起點、不含終點。這份示範檔只設定分層，未啟動推論。正式部署須換成真實模型、manifest SHA-256、層數及兩台主機的完整 ID，並將相同檔案同步至每一台。記憶體能否容納由 Mesh-LLM 啟動時驗證。</div>
</section>`,
);
function showSplit(animate = false) {
  const cut = byId("cut").valueAsNumber;
  const plan = makeLock({ ...exampleSplit, cuts: [cut] });
  byId("count-left").textContent = cut;
  byId("strip").innerHTML = Array.from(
    { length: exampleSplit.layer_count },
    (_, i) =>
      '<span style="height:26px;border-radius:3px;background:var(--' +
      (i < cut ? "green" : "blue") +
      ')"></span>',
  ).join("");
  plan.stages.forEach(({ layer_start: start, layer_end: end }, i) => {
    byId(i ? "right" : "left").textContent =
      "主機 " + (i + 1) + " · [" + start + ", " + end + ") · " + (end - start) + " 層";
  });
  byId("json").textContent = JSON.stringify(plan, null, 2);
  byId("toml").textContent = configToml(plan);
  if (animate) explain({plan});
}
byId("cut").oninput = () => showSplit(true);
function exportPlan(toml) {
  const url = URL.createObjectURL(
    new Blob([byId(toml ? "toml" : "json").textContent], { type: toml ? "text/plain" : "application/json" }),
  );
  const link = document.createElement("a");
  link.download = toml ? "example-mesh.toml" : "example-topology-lock.json";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
byId("download").onclick = () => exportPlan(false);
byId("config").onclick = () => exportPlan(true);
showSplit();

lab.insertAdjacentHTML("beforeend", `
<section class="panel stack" style="margin-top:20px">
  <div class="row">
    <h2>判讀本機量測結果</h2>
    <a href="https://jonathanttt.github.io/compute-lab-integration/">八項實驗整合版 ↗</a>
  </div>
  <label>匯入整合版 measure.mjs 產生的 summary.json（最多 64 KiB）
    <input type="file" id="mb-summary" accept=".json,application/json" style="display:block;width:100%;min-width:0;margin-top:8px">
  </label>
  <div class="stack" aria-live="polite">
    <strong id="mb-source">尚未匯入</strong>
    <div id="mb-metrics" class="muted" hidden></div>
    <div id="mb-evidence" class="tip">在整合版目錄執行 node measure.mjs --fixture，將輸出存成 UTF-8 JSON 即可練習判讀。</div>
  </div>
  <small>檔案只在瀏覽器內讀取。來源依檔案宣告，無法驗證真偽。摘要無法證明單次請求如何切層、實體主機台數或 GPU 是否參與。</small>
</section>`);

const count = (value, min, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
function interpret(data) {
  const { mode, providerHeaderMatched, ttftMs, totalMs, textEvents, completionTokens, stageWindow: w } = data;
  const fixture = mode === "synthetic_localhost_fixture";
  if ((!fixture && mode !== "live_loopback_api") || providerHeaderMatched !== true ||
      !Number.isFinite(ttftMs) || ttftMs < 0 || !Number.isFinite(totalMs) || totalMs < ttftMs ||
      !count(textEvents, 1) || !(completionTokens === null || count(completionTokens, 0)) ||
      [data.perRequestSplit, data.physicalHostCount, data.gpuExecution].some(value => value !== "unknown"))
    throw Error("Invalid measurement");

  let evidence;
  const { observation, readyStages, endpointCount, stagesWithSelectedDevice: devices,
    stagesWithCounterIncrease: raised, multiEndpointActivityInWindow: activity } = w;
  if (observation === "same_ready_topology") {
    const advanced = endpointCount >= 2 && raised === readyStages;
    if (!count(readyStages, 1) || !count(endpointCount, 1, readyStages) ||
        !count(devices, 0, readyStages) || !(raised === null || count(raised, 0, readyStages)) ||
        activity !== (advanced ? "all_stage_counters_advanced" : "unknown"))
      throw Error("Inconsistent stage counters");
    evidence = endpointCount + " 個端點，" + readyStages + " 個就緒階段。" +
      (advanced ? "觀測期間所有階段的計數器都有增加，可能包含其他同時執行的請求。" :
        (raised === null ? "計數器無法比較。" : raised + " 個階段的計數器增加。") +
        "無法確認所有階段都在多個端點上執行。");
  } else {
    const reasons = new Map([
      ["disabled", "未啟用階段觀測。"],
      ["no_unique_ready_snapshot", "無法取得唯一且就緒的拓撲。"],
      ["topology_changed", "觀測前後拓撲已改變。"],
    ]);
    if (!reasons.has(observation) || activity !== "unknown" ||
        [readyStages, endpointCount, devices, raised].some(value => value !== null))
      throw Error("Invalid stage observation");
    evidence = reasons.get(observation) + "無法從摘要判定多端點活動。";
  }
  return {
    source: fixture ? "合成範例 · 未執行模型" : "本機 API 紀錄 · 服務節點標頭相符",
    metrics: "首段可見文字 " + ttftMs + " ms · 串流總計 " + totalMs + " ms · " +
      textEvents + " 次文字事件 · " + (completionTokens === null ? "未回報 token 數" : completionTokens + " tokens"),
    evidence: (fixture ? "以下數據均為模擬。" : "") + evidence,
  };
}
byId("summary").onchange = async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  let result;
  try {
    if (!file.size || file.size > 65536) throw Error("Invalid size");
    result = interpret(JSON.parse(await file.text()));
  } catch {
    result = { source: "無法讀取摘要", metrics: "",
      evidence: "請選取小於或等於 64 KiB 的 UTF-8 JSON，並確認欄位符合 measure.mjs 的輸出。" };
  }
  if (input.files[0] !== file) return;
  for (const key of ["source", "metrics", "evidence"]) byId(key).textContent = result[key];
  byId("metrics").hidden = !result.metrics;
};
