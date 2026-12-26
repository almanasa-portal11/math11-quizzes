const $ = s => document.querySelector(s), app = $("#app");
const AR = n => Number(n).toLocaleString("ar-EG");
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let unit = 1, roster = null;

async function api(body) {
  // نص عادي لتجنب طلب CORS المسبق الذي لا يدعمه Apps Script
  const r = await fetch(API_URL, { method: "POST", body: JSON.stringify(body) });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d;
}
const errorText = e => /[\u0600-\u06FF]/.test(e.message) ? e.message : "تعذّر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.";

function home() {
  const list = QUIZZES.filter(q => q.unit === unit);
  app.innerHTML = `<div class="tabs">${[1,2].map(u => `<button data-u="${u}" aria-pressed="${u===unit}">${u===1?"الوحدة الأولى":"الوحدة الثانية"}</button>`).join("")}</div>
  <h2>${unit===1?"المتجهات والهندسة الفراغية":"الأنظمة والمعادلات"}</h2>
  <div class="list">${list.map(q => `<button data-q="${q.id}" class="${q.isUnit?"unit":""}"><span>${esc(q.title)}</span><small>${AR(q.questions.length)} سؤالاً</small></button>`).join("")}</div>`;
  app.querySelectorAll("[data-u]").forEach(b => b.onclick = () => { unit = +b.dataset.u; home(); });
  app.querySelectorAll("[data-q]").forEach(b => b.onclick = () => login(QUIZZES.find(q => q.id === b.dataset.q)));
}

async function login(quiz) {
  scrollTo(0, 0);
  app.innerHTML = `<div class="panel">جارٍ التحميل…</div>`;
  try { roster = roster || (await api({ action: "roster" })).students; }
  catch (e) { app.innerHTML = `<div class="panel"><p class="msg">${esc(errorText(e))}</p><button id="back">رجوع</button></div>`; $("#back").onclick = home; return; }
  const fixed = Object.keys(roster).length > 0, me = store.get("me") || {};
  const opts = (a, sel) => `<option value="">اختر…</option>` + a.map(x => `<option ${x===sel?"selected":""}>${esc(x)}</option>`).join("");
  app.innerHTML = `<div class="panel"><h2>${esc(quiz.title)}</h2>
  <label class="field">الشعبة<select id="sec">${opts(fixed ? Object.keys(roster) : SECTIONS, me.section)}</select></label>
  <label class="field">${fixed ? 'الاسم<select id="name"></select>' : 'الاسم الرباعي<input id="name" autocomplete="name">'}</label>
  <p class="msg" id="msg" role="alert"></p>
  <button class="main" id="go">ابدأ الاختبار</button> <button id="back">رجوع</button></div>`;
  const fill = () => { if (fixed) $("#name").innerHTML = opts(roster[$("#sec").value] || [], me.name); };
  fill(); $("#sec").onchange = fill;
  if (!fixed) $("#name").value = me.name || "";
  $("#back").onclick = home;
  $("#go").onclick = async () => {
    const who = { section: $("#sec").value, name: $("#name").value.trim().replace(/\s+/g, " ") };
    if (!who.section || who.name.length < 5) return $("#msg").textContent = "اختر الشعبة واكتب اسمك كاملاً.";
    $("#go").disabled = true; $("#msg").textContent = "";
    try {
      const s = await api({ action: "start", quiz: quiz.id, ...who });
      if (s.used >= 2) { $("#msg").textContent = `استخدمت المحاولتين. أعلى علامة لك: ${AR(s.best)} من ${AR(quiz.questions.length)}`; return; }
      store.set("me", who);
      take(quiz, who, s.used + 1);
    } catch (e) { $("#msg").textContent = errorText(e); }
    finally { const b = $("#go"); if (b) b.disabled = false; }
  };
}

function take(quiz, who, attempt) {
  const key = ["draft", quiz.id, who.section, who.name, attempt].join("|");
  const d = store.get(key) || { answers: quiz.questions.map(() => -1), id: Date.now() + "-" + Math.random().toString(36).slice(2) };
  const n = quiz.questions.length, L = ["أ","ب","جـ","د"];
  app.innerHTML = `<h2>${esc(quiz.title)}</h2><p>${esc(who.name)}، شعبة ${esc(who.section)}. المحاولة ${AR(attempt)} من ٢</p>
  <div class="bar"><span id="count"></span><progress id="prog" max="${n}"></progress></div>
  ${quiz.questions.map((q, i) => `<fieldset><legend>${AR(i+1)}) ${q.q}</legend><div class="opts">${q.o.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}" ${d.answers[i]===j?"checked":""}><span>${L[j]}) ${o}</span></label>`).join("")}</div></fieldset>`).join("")}
  <p class="msg" id="msg" role="alert"></p><button class="main" id="send">سلّم الاختبار</button> <button id="back">خروج</button>`;
  scrollTo(0, 0);
  let confirmed = false;
  const update = () => { const c = d.answers.filter(a => a >= 0).length; $("#count").textContent = `أجبت ${AR(c)} من ${AR(n)}`; $("#prog").value = c; store.set(key, d); };
  app.querySelectorAll("input").forEach(el => el.onchange = () => { d.answers[+el.name.slice(1)] = +el.value; confirmed = false; $("#send").textContent = "سلّم الاختبار"; update(); });
  update();
  $("#back").onclick = home;
  $("#send").onclick = async () => {
    const left = d.answers.filter(a => a < 0).length;
    if (!confirmed) { confirmed = true; $("#msg").textContent = left ? `بقي ${AR(left)} دون إجابة.` : ""; $("#send").textContent = "تأكيد التسليم"; return; }
    $("#send").disabled = true; $("#msg").textContent = "جارٍ التسليم…";
    try {
      const r = await api({ action: "submit", quiz: quiz.id, answers: d.answers, id: d.id, ...who });
      try { localStorage.removeItem(key); } catch {}
      result(quiz, d.answers, r);
    } catch (e) { $("#msg").textContent = errorText(e); $("#send").disabled = false; }
  };
}

function result(quiz, answers, r) {
  const L = ["أ","ب","جـ","د"];
  app.innerHTML = `<div class="panel"><h2>${esc(quiz.title)}</h2><div class="score">${AR(r.score)} / ${AR(r.total)}</div>
  <p>${r.correct ? "هذه مراجعة إجاباتك." : "تم حفظ علامتك. تظهر الإجابات الصحيحة بعد المحاولة الثانية."}</p><button class="main" id="back">العودة للاختبارات</button></div>` +
  (r.correct ? quiz.questions.map((q, i) => `<fieldset><legend>${AR(i+1)}) ${q.q}</legend><div class="opts">${q.o.map((o, j) => `<label class="${j===r.correct[i]?"ok":j===answers[i]?"no":""}">${L[j]}) ${o}${j===r.correct[i]?" ✓":j===answers[i]?" ✗":""}</label>`).join("")}</div></fieldset>`).join("") : "");
  $("#back").onclick = home;
  scrollTo(0, 0);
}
home();
