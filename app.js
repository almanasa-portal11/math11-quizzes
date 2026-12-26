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
  const unitName = unit === 1 ? "المتجهات والهندسة الفراغية" : "الأنظمة والمعادلات";
  const total = list.reduce((s, q) => s + q.questions.length, 0);
  const row = q => {
    const m = q.title.match(/^([٠-٩]+-[٠-٩]+):\s*(.+)$/);
    const code = m ? m[1] : (q.isUnit ? "و" : "");
    const name = m ? m[2] : q.title;
    return `<button data-q="${q.id}" class="row${q.isUnit ? " row--unit" : ""}">
      <span class="row-main">${code ? `<span class="row-code">${esc(code)}</span>` : ""}<span class="row-text">${esc(name)}</span></span>
      <span class="row-meta"><span class="count">${AR(q.questions.length)} سؤالاً</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>
    </button>`;
  };
  app.innerHTML = `<div class="segmented" role="tablist" aria-label="اختيار الوحدة">${[1,2].map(u => `<button data-u="${u}" role="tab" aria-pressed="${u===unit}">${u===1?"الوحدة الأولى":"الوحدة الثانية"}</button>`).join("")}</div>
  <div class="unit-head"><div><h2>${unitName}</h2><p>${AR(list.length)} اختبارات · ${AR(total)} سؤالاً</p></div><span class="chip">محاولتان لكل اختبار</span></div>
  <div class="list">${list.map(row).join("")}</div>`;
  app.querySelectorAll("[data-u]").forEach(b => b.onclick = () => { unit = +b.dataset.u; home(); });
  app.querySelectorAll("[data-q]").forEach(b => b.onclick = () => login(QUIZZES.find(q => q.id === b.dataset.q)));
}

async function login(quiz) {
  scrollTo(0, 0);
  app.innerHTML = `<div class="card"><p class="who">جارٍ التحميل…</p></div>`;
  try { roster = roster || (await api({ action: "roster" })).students; }
  catch (e) { app.innerHTML = `<div class="card"><p class="msg">${esc(errorText(e))}</p><div class="actions"><button class="btn" id="back">رجوع</button></div></div>`; $("#back").onclick = home; return; }
  const fixed = Object.keys(roster).length > 0, me = store.get("me") || {};
  const opts = (a, sel) => `<option value="">اختر…</option>` + a.map(x => `<option ${x===sel?"selected":""}>${esc(x)}</option>`).join("");
  app.innerHTML = `<div class="card login-card">
  <p class="eyebrow">بيانات الطالب</p>
  <h2>${esc(quiz.title)}</h2>
  <p class="who">${fixed ? "اختر شعبتك واسمك من القائمة، ثم ابدأ الاختبار." : "اختر الشعبة واكتب اسمك الرباعي، ثم ابدأ الاختبار."}</p>
  <div class="fields">
  <label class="field">الشعبة<select id="sec">${opts(fixed ? Object.keys(roster) : SECTIONS, me.section)}</select></label>
  <label class="field">${fixed ? 'الاسم<select id="name"></select>' : 'الاسم الرباعي<input id="name" autocomplete="name">'}</label>
  </div>
  <p class="msg" id="msg" role="alert"></p>
  <div class="actions"><button class="btn main" id="go">ابدأ الاختبار</button><button class="btn" id="back">رجوع</button></div></div>`;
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
  app.innerHTML = `<div class="quiz-head"><p class="eyebrow">المحاولة ${AR(attempt)} من ٢</p><h2>${esc(quiz.title)}</h2><p class="who">${esc(who.name)} · شعبة ${esc(who.section)}</p></div>
  <div class="bar"><div class="bar-top"><span id="count"></span><span class="bar-hint">تقدّمك في الاختبار</span></div><progress id="prog" max="${n}" value="0"></progress></div>
  <div class="questions">${quiz.questions.map((q, i) => `<fieldset><legend>${AR(i+1)}) ${q.q}</legend><div class="opts">${q.o.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}" ${d.answers[i]===j?"checked":""}><span>${L[j]}) ${o}</span></label>`).join("")}</div></fieldset>`).join("")}</div>
  <p class="msg" id="msg" role="alert"></p>
  <div class="actions"><button class="btn main" id="send">سلّم الاختبار</button><button class="btn" id="back">خروج</button></div>`;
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
  app.innerHTML = `<div class="card result-card"><p class="eyebrow">نتيجتك</p><p class="score-label">${esc(quiz.title)}</p><div class="score">${AR(r.score)}<small> / ${AR(r.total)}</small></div>
  <p class="result-note">${r.correct ? "هذه مراجعة إجاباتك، مع الإجابات الصحيحة أدناه." : "تم حفظ علامتك. تظهر الإجابات الصحيحة بعد المحاولة الثانية."}</p>
  <div class="actions"><button class="btn main" id="back">العودة للاختبارات</button></div></div>` +
  (r.correct ? `<p class="review-head">مراجعة الإجابات</p><div class="questions">` + quiz.questions.map((q, i) => `<fieldset><legend>${AR(i+1)}) ${q.q}</legend><div class="opts">${q.o.map((o, j) => `<label class="${j===r.correct[i]?"ok":j===answers[i]?"no":""}"><span>${L[j]}) ${o}${j===r.correct[i]?" ✓":j===answers[i]?" ✗":""}</span></label>`).join("")}</div></fieldset>`).join("") + `</div>` : "");
  $("#back").onclick = home;
  scrollTo(0, 0);
}
home();
