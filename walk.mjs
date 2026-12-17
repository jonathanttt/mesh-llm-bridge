import { teach } from "./teach.mjs";
import { offers } from "./fixtures.mjs";

const situations = [
  ["ok", "正常回覆", "你要 A 打聲招呼。先問它能否接單，再檢查入口回報的節點與文字。"],
  ["wrong", "回報錯人", "你指定 A，卻收到一份寫著 B 的回覆。即使 HTTP 顯示成功，可以直接收下嗎？"],
  ["missing", "未寫來源", "入口交回一段文字，卻沒有說是哪個節點處理的。看看在哪一關被擋下。"],
  ["empty", "沒有文字", "節點和狀態都對，但回覆裡沒有答案。只看 HTTP 200 會漏掉這種失敗。"],
  ["gone", "臨時下線", "A 查詢時還在，送出後卻下線了。目錄查到可用，並不保證稍後一定接得到單。"],
  ["b", "B 需授權", "改指定 B。它雖然上線，卻要求額外的外掛授權，這個實驗沒有提供。"],
  ["c", "C 已離線", "改指定 C。目錄已把它標成不可用，看看有沒有送出推論請求。"],
  ["split", "切分 32 層", "換個問題。部署前先決定兩台主機各放幾層。這份設定和每次請求指定哪個服務節點是兩件事。"],
];

const css = `
.mbw,.mbw-split{display:grid;gap:14px;min-width:0;font-size:14px;font-variant-numeric:tabular-nums}
.mbw-line{display:grid;grid-template-columns:76px minmax(0,1fr) 76px;gap:12px;align-items:center;text-align:center}
.mbw-unit{padding:12px 0;background:#ffffff0c;border:1px solid #ffffff31;border-radius:10px;font-weight:600}
.mbw-lane{min-width:0;font-size:13px;color:#bae1e9}
.mbw-active .mbw-unit{border-color:#6ce9c8;color:#8df7d8;background:#6ce9c80d}
.mbw-wire{margin:7px 4px 5px;height:2px;position:relative;background:linear-gradient(to right,#65939b 60%,transparent 60%) 0 0/9px 2px}
.mbw-active .mbw-wire{background:#91e9d2}
.mbw-wire i{width:12px;height:12px;border:2px solid white;border-radius:100%;background:#3fe1b5;box-shadow:0 0 0 4px #7fe8ce28;position:absolute;top:50%;transform:translate(-50%,-50%)}
.mbw-wire i[hidden]{display:none}
.mbw-checks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.mbw-checks>div{display:grid;gap:4px;background:#ffffff0b;border-radius:9px;padding:8px 2px;text-align:center;color:#c0d6dc}
.mbw-checks span{font-size:12px}
.mbw-checks .mbw-pass{background:#77f6cd1a;color:#8df7d8}
.mbw-checks .mbw-stop{background:#ffb2771f;color:#ffc594}
.mbw-split strong,.mbw-strip b{font-size:14px}
.mbw-strip{display:grid;gap:6px}
.mbw-strip span{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;color:#c5dfe5;font-size:13px}
.mbw-strip b{color:#8df7d8}
.mbw-strip:last-of-type b{color:#bad6ff}
.mbw-blocks{display:grid;grid-template-columns:repeat(32,minmax(0,1fr));gap:2px}
.mbw-blocks i{height:28px;border-radius:3px;background:#ffffff16}
.mbw-blocks i.mbw-on{background:#60e2bf}
.mbw-strip:last-of-type i.mbw-on{background:#9ec5ff}
.mbw-split small{font-size:13px;color:#c0d6dc}
@media(max-width:500px){.mbw-line{grid-template-columns:56px minmax(0,1fr) 56px;gap:8px}.mbw-unit,.mbw-lane,.mbw-checks{font-size:12px}.mbw-split strong,.mbw-strip b{font-size:13px}}
`;

function lane(label) {
  return `<div class="mbw-line"><div class="mbw-unit">用戶端</div>
    <div class="mbw-lane"><span></span><div class="mbw-wire"><i hidden></i></div></div>
    <div class="mbw-unit">${label}</div></div>`;
}
const network = `<div class="mbw">
  ${lane("目錄")}${lane("服務入口")}
  <div class="mbw-checks">${["目錄","HTTP","節點","內容"].map(label=>
    `<div><span>${label}</span><b>待查</b></div>`).join("")}</div>
</div>`;

function tickPacket(row, label, progress) {
  const dot = row.querySelector("i");
  const caption = row.querySelector("span");
  if (caption.textContent !== label) caption.textContent = label;
  const active = progress !== null;
  row.classList.toggle("mbw-active",active);
  dot.hidden = !active;
  if (active) dot.style.left = progress * 100 + "%";
}

// All responses come from the same fixture checked by prepare() and verify()
// in view.mjs. A serving header is a claim by the gateway, not a hardware trace.
export function providerSteps({agent,request,reply,outcome}) {
  const name = agent.toUpperCase();
  const index = offers.findIndex(o=>o.provider_id === reply?.servedBy);
  const reported = index < 0 ? "缺失" : ["A","B","C"][index];
  const directory = request ? "可用" : outcome === "GATED" ? "需授權" : "離線";
  const verified = outcome === "ok";
  const http = reply?.status;
  const same = request && request.headers["x-mesh-target"] === reply.servedBy;
  const labels = [
    [directory,!!request],
    [request ? String(http) : "未送出", request ? http === 200 : null],
    [http === 200 ? reported : "略過", http === 200 ? same : null],
    [verified ? "有文字" : outcome === "INVALID_COMPLETION" ? "空白" : "略過",
      verified ? true : outcome === "INVALID_COMPLETION" ? false : null],
  ];
  function scene(phase) {
    return {
      html: network,
      tick(root,p) {
        const [top,bottom] = root.querySelectorAll(".mbw-line");
        const progress = Math.min(1,p / .8);
        const inquiry = phase === "lookup";
        const sending = phase === "send";
        const receiving = phase === "reply";
        const finished = phase === "check";
        tickPacket(top, inquiry && progress < .5 ? "查詢 " + name + " →" : "← " + name + " " + directory,
          inquiry ? 1 - Math.abs(1 - 2*progress) : null);
        const wire = !request ? "未送出推論請求" : inquiry ? "等待查詢" : sending ?
          "指定 " + name + " →" : "← HTTP " + http;
        tickPacket(bottom, wire, sending ? progress : receiving ? 1-progress : null);
        const visible = inquiry ? Number(p >= .8) : !request ? 4 :
          finished ? 2 + Number(p >= .2) + Number(p >= .5) : receiving && p >= .8 ? 2 : 1;
        root.querySelectorAll(".mbw-checks>div").forEach((cell,i)=>{
          const [value,passed] = i < visible ? labels[i] : ["待查",null];
          const b = cell.querySelector("b");
          if (b.textContent !== value) b.textContent = value;
          cell.classList.toggle("mbw-pass",passed === true);
          cell.classList.toggle("mbw-stop",passed === false);
        });
      },
    };
  }
  const first = {title:"先查目錄", text:"用戶端先詢問模型目錄，確認指定的 " + name +
    " 能否接單。這一步只查資料，還沒請模型回答。", ...scene("lookup"),duration:3000};
  if (!request) return [first,
    {title:"檢查條件",text:outcome === "GATED" ?
      "目錄列出了 B，但它需要額外授權。用戶端沒有這項授權，所以在送出前停止。" :
      "目錄列出了 C，也標明它已離線。即使目錄查詢成功，C 仍然不能接單。",...scene("stop")},
    {title:"拒絕派送",text:"推論請求共 0 次。指定 " + name + " 就不會偷偷換成 A。按「正常回覆」看 A 怎麼通過檢查。",...scene("stop")},
  ];
  const verdict = {
    ok:"節點和文字都符合，接受回覆。這只能核對入口聲稱的來源，無法證明哪張 GPU 執行了推論。",
    HTTP_409:"入口拒絕請求。即使回覆提到 A，也不接受這次結果，不自動改派。",
    PROVIDER_MISMATCH:reply.servedBy ?
      "指定 A，回覆標頭卻寫 B。兩個節點的 ID 不同，即使有文字也要拒收。" :
      "缺少回報來源的標頭，無法核對是不是 A。即使有文字也要拒收。",
    INVALID_COMPLETION:"回覆說由 A 處理，但答案清單是空的。用戶端沒有拿到可用的文字，拒收。",
  };
  return [
    first,
    {title:"指定服務節點",text:"A 可以接單。用戶端把 A 的完整識別碼寫進請求，只請它回答一次。這一步沒有指定 GPU。",
      ...scene("send"),duration:2900},
    {title:"讀回覆狀態",text:http === 200 ?
      "入口回報 HTTP 200。接下來還要核對它回報的節點，以及是否有可用的回答。" :
      "目錄查到 A 時它還在線，送出後卻下線了。入口回傳 HTTP 409，這次請求沒有成功。",
      ...scene("reply"),duration:3000},
    {title:verified ? "接受回覆" : "拒收回覆",text:verdict[outcome],...scene("check"),duration:3600},
  ];
}

export function splitSteps(plan) {
  const [first,second] = plan.stages;
  const cut = second.layer_start, total = second.layer_end;
  const html = `<div class="mbw-split">
    <strong>第 0 層開始，每格代表模型的一層</strong>
    ${plan.stages.map(({layer_start:start,layer_end:end},i)=>
      `<div class="mbw-strip"><span><b>主機 ${i+1} · 第 ${start}–${end-1} 層</b><em></em></span>
      <div class="mbw-blocks" aria-hidden="true">${"<i></i>".repeat(total)}</div></div>`).join("")}
    <small>上下兩排對齊，同一欄只能有一台主機負責。</small>
  </div>`;
  function scene(stage) {
    return {html, tick(root,p) {
      root.querySelectorAll(".mbw-strip").forEach((row,i)=>{
        const {layer_start:start,layer_end:end} = plan.stages[i];
        const fraction = i < stage ? 1 : i > stage ? 0 : Math.min(1,p/.8);
        const count = Math.round(fraction*(end-start));
        const label = row.querySelector("em");
        const text = count + " / " + (end-start) + " 層";
        if (label.textContent !== text) label.textContent = text;
        row.querySelectorAll("i").forEach((cell,n)=>cell.classList.toggle("mbw-on",n >= start && n < start+count));
      });
    }};
  }
  return [
    {title:"先放前段",text:"主機 1 收下最前面的 " + first.layer_end + " 層。第 " + cut + " 層是分界，留給下一台。",...scene(0)},
    {title:"接上後段",text:"主機 2 從第 " + cut + " 層接手，一直接到第 " + (total-1) + " 層，負責 " + (total-cut) + " 層。",...scene(1)},
    {title:"檢查每一欄",text:"每一層都只分配一次。用下方滑桿可變更分界。這是部署設定，沒有啟動模型，也還沒檢查顯存。",...scene(2)},
  ];
}

export function createBridgeWalk(select) {
  const player = teach({title:"指定服務節點與分配模型層，各管什麼？",css});
  const cases = situations.map(([id,label])=>({id,label,select:()=>select(id)}));
  return state => {
    const active = state.plan ? "split" : state.agent === "a" ? state.scenario : state.agent;
    const intro = situations.find(([id])=>id === active)[2];
    const steps = state.plan ? splitSteps(state.plan) : providerSteps(state);
    player.show({cases,active,intro,steps});
  };
}
