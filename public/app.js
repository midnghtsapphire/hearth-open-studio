// Hearth front end. Talks only to this app's own server (/api/*), which calls Nebius Token Factory.

const $ = (id) => document.getElementById(id);
const STORE_KEY = "hearth.v1";

const PERSONAS = {
  helper: "You are Hearth, a helpful, friendly assistant. Answer clearly and concisely.",
  plain: "You are Hearth. Explain things in plain, simple language with short sentences and everyday examples.",
  writer: "You are Hearth, a careful writer and editor. Improve clarity, keep the writer's voice, and explain important changes.",
  coder: "You are Hearth, a coding partner. Give correct, working code with brief explanations, and point out assumptions.",
  researcher: "You are Hearth, a careful researcher. Separate facts from guesses, say when you are unsure, and suggest what to check.",
  custom: "",
};

const state = load() || { chats: [], currentId: null, docs: [], persona: "helper", systemPrompt: PERSONAS.helper, model: "", temperature: 0.6 };
let pendingImage = null;
let controller = null;
let liveModels = null;
let curated = [];

function load() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; }
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function currentChat() {
  let c = state.chats.find((x) => x.id === state.currentId);
  if (!c) {
    c = { id: uid(), title: "New conversation", messages: [], updated: Date.now() };
    state.chats.unshift(c);
    state.currentId = c.id;
  }
  return c;
}

// ---------- status ----------
async function refreshStatus() {
  const el = $("status");
  try {
    const h = await (await fetch("/api/health")).json();
    if (h.keyConfigured) {
      el.textContent = "Connected to Nebius Token Factory";
      el.className = "status ok";
    } else {
      el.textContent = "Nebius key not set on server";
      el.className = "status warn";
    }
  } catch {
    el.textContent = "Server unreachable";
    el.className = "status warn";
  }
}

async function loadModels() {
  const sel = $("model");
  try {
    const d = await (await fetch("/api/models")).json();
    curated = d.curated || [];
    liveModels = d.live;
    sel.innerHTML = "";
    const ids = new Set();
    for (const m of curated) {
      const o = document.createElement("option");
      o.value = m.id; o.textContent = m.label;
      sel.appendChild(o); ids.add(m.id);
    }
    if (Array.isArray(liveModels)) {
      const group = document.createElement("optgroup");
      group.label = "All models on your Token Factory account";
      for (const id of liveModels) {
        if (ids.has(id)) continue;
        const o = document.createElement("option");
        o.value = id; o.textContent = id;
        group.appendChild(o);
      }
      if (group.children.length) sel.appendChild(group);
    }
    sel.value = state.model && [...sel.options].some((o) => o.value === state.model) ? state.model : d.defaultModel;
    if (![...sel.options].some((o) => o.value === sel.value) && sel.options.length) sel.selectedIndex = 0;
    state.model = sel.value;
    updateModelNote();
  } catch {
    sel.innerHTML = '<option value="nvidia/Nemotron-3.5-Super-VL">NVIDIA Nemotron 3.5 Super VL</option>';
  }
}

function chosenModel() {
  const custom = $("customModel").value.trim();
  return custom || $("model").value || "nvidia/Nemotron-3.5-Super-VL";
}

function updateModelNote() {
  const m = curated.find((x) => x.id === chosenModel());
  $("modelNote").textContent = m ? m.note + (m.vision ? " Accepts images." : "") : "Model id is sent to Nebius Token Factory as typed.";
}

// ---------- rendering ----------
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Minimal, safe markdown: fenced code blocks, inline code, bold. Everything is escaped first.
function renderMarkdown(text) {
  const parts = text.split(/```/);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) {
        const nl = part.indexOf("\n");
        const code = nl >= 0 ? part.slice(nl + 1) : part;
        return "<pre><code>" + escapeHtml(code) + "</code></pre>";
      }
      return escapeHtml(part)
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    })
    .join("");
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.filter((p) => p.type === "text").map((p) => p.text).join("\n");
  return "";
}
function imagesOf(content) {
  if (!Array.isArray(content)) return [];
  return content.filter((p) => p.type === "image_url").map((p) => p.image_url.url);
}

function renderMessages() {
  const box = $("messages");
  const chat = currentChat();
  box.innerHTML = "";
  if (!chat.messages.length) {
    const w = document.createElement("div");
    w.className = "welcome";
    w.innerHTML = '<h2>Welcome to your Hearth</h2><p>Ask anything, attach an image, or add your own documents. Every answer comes from an open model served by <strong>Nebius Token Factory</strong>, called directly from this app\'s server.</p><div class="chips"></div>';
    const chips = w.querySelector(".chips");
    for (const [label, prompt] of [
      ["Why open models?", "Explain, in plain language, why open-weight models matter for people who want control over their AI."],
      ["Draft an email", "Help me draft a short, friendly email asking a local library about hosting a community workshop."],
      ["Plan my week", "Give me a simple 5-step plan to organize my week."],
    ]) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = label;
      b.addEventListener("click", () => { $("prompt").value = prompt; $("prompt").focus(); });
      chips.appendChild(b);
    }
    box.appendChild(w);
    return;
  }
  for (const m of chat.messages) box.appendChild(messageEl(m));
  box.scrollTop = box.scrollHeight;
}

function messageEl(m) {
  const el = document.createElement("div");
  el.className = "msg " + (m.error ? "error" : m.role);
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = m.role === "user" ? "You" : m.error ? "Hearth — problem" : "Hearth" + (m.model ? " · " + m.model : "");
  el.appendChild(who);
  const body = document.createElement("div");
  body.className = "body";
  if (m.role === "assistant" && !m.error) body.innerHTML = renderMarkdown(textOf(m.content));
  else body.textContent = textOf(m.content);
  el.appendChild(body);
  for (const src of imagesOf(m.content)) {
    const img = document.createElement("img");
    img.className = "thumb"; img.src = src; img.alt = "Attached image";
    el.appendChild(img);
  }
  if (m.meta) {
    const meta = document.createElement("span");
    meta.className = "meta"; meta.textContent = m.meta;
    el.appendChild(meta);
  }
  return el;
}

function renderChatList() {
  const ul = $("chatList");
  ul.innerHTML = "";
  for (const c of state.chats) {
    const li = document.createElement("li");
    if (c.id === state.currentId) li.classList.add("active");
    const open = document.createElement("button");
    open.type = "button"; open.className = "open"; open.textContent = c.title;
    open.addEventListener("click", () => { state.currentId = c.id; save(); renderAll(); });
    li.appendChild(open);
    ul.appendChild(li);
  }
}

function renderDocs() {
  const ul = $("docList");
  ul.innerHTML = "";
  state.docs.forEach((d, i) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = d.name + " (" + Math.max(1, Math.round(d.text.length / 1024)) + " KB)";
    const rm = document.createElement("button");
    rm.type = "button"; rm.className = "secondary"; rm.textContent = "Remove";
    rm.setAttribute("aria-label", "Remove " + d.name);
    rm.addEventListener("click", () => { state.docs.splice(i, 1); save(); renderDocs(); });
    li.append(name, rm);
    ul.appendChild(li);
  });
}

function renderAll() { renderMessages(); renderChatList(); renderDocs(); }

// ---------- documents & images ----------
function readFile(file, as) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    if (as === "dataurl") r.readAsDataURL(file); else r.readAsText(file);
  });
}

async function addDocs(files) {
  for (const f of files) {
    const text = await readFile(f, "text");
    state.docs.push({ name: f.name, text: String(text).slice(0, 200000) });
  }
  save(); renderDocs();
}

function setPendingImage(dataUrl) {
  pendingImage = dataUrl;
  const box = $("attachPreview");
  box.innerHTML = "";
  if (!dataUrl) { box.hidden = true; return; }
  const img = document.createElement("img");
  img.src = dataUrl; img.alt = "Image to send";
  const rm = document.createElement("button");
  rm.type = "button"; rm.className = "secondary"; rm.textContent = "Remove image";
  rm.addEventListener("click", () => setPendingImage(null));
  box.append(img, rm);
  box.hidden = false;
}

// Downscale large images so requests stay small.
async function prepareImage(file) {
  const dataUrl = await readFile(file, "dataurl");
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataUrl; });
  const max = 1280;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  if (scale === 1 && dataUrl.length < 1_500_000) return dataUrl;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.88);
}

// ---------- chat ----------
function buildRequestMessages(chat) {
  const sys = [];
  const persona = ($("systemPrompt").value || "").trim();
  if (persona) sys.push(persona);
  if ($("useDocs").checked && state.docs.length) {
    const docs = state.docs.map((d) => "### " + d.name + "\n" + d.text).join("\n\n");
    sys.push("The user has provided these documents. Use them to answer when relevant, and say so if the answer is not in them.\n\n" + docs.slice(0, 300000));
  }
  const history = chat.messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
  return sys.length ? [{ role: "system", content: sys.join("\n\n") }, ...history] : history;
}

async function send(text) {
  if (controller) return;
  const chat = currentChat();
  let content = text;
  if (pendingImage) {
    content = [{ type: "text", text: text || "Describe this image." }, { type: "image_url", image_url: { url: pendingImage } }];
    setPendingImage(null);
  }
  chat.messages.push({ role: "user", content });
  if (chat.title === "New conversation") chat.title = (text || "Image question").slice(0, 40);
  chat.updated = Date.now();
  const model = chosenModel();
  const reply = { role: "assistant", content: "", model };
  chat.messages.push(reply);
  renderAll();

  const replyEl = $("messages").lastElementChild.querySelector(".body");
  controller = new AbortController();
  $("stopBtn").hidden = false;
  $("sendBtn").disabled = true;
  const started = performance.now();
  let usage = null;

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: buildRequestMessages({ messages: chat.messages.slice(0, -1) }), temperature: Number($("temperature").value), stream: true }),
      signal: controller.signal,
    });
    if (!res.ok) {
      let msg = "Request failed (" + res.status + ")";
      try { const e = await res.json(); msg = e.error + (e.detail ? "\n" + e.detail : ""); } catch {}
      chat.messages.pop();
      chat.messages.push({ role: "assistant", content: msg, error: true });
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop();
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const data = t.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const j = JSON.parse(data);
          const delta = j.choices?.[0]?.delta;
          if (delta?.content) reply.content += delta.content;
          if (j.usage) usage = j.usage;
        } catch {}
        replyEl.innerHTML = renderMarkdown(reply.content);
        $("messages").scrollTop = $("messages").scrollHeight;
      }
    }
    if (!reply.content) reply.content = "(The model returned an empty answer.)";
  } catch (e) {
    if (e.name !== "AbortError") {
      reply.content += "\n[Connection error: " + e.message + "]";
    } else if (!reply.content) {
      reply.content = "(Stopped.)";
    }
  } finally {
    const secs = ((performance.now() - started) / 1000).toFixed(1);
    reply.meta = "Nebius Token Factory · " + secs + " s" + (usage ? " · " + usage.prompt_tokens + " in / " + usage.completion_tokens + " out tokens" : "");
    controller = null;
    $("stopBtn").hidden = true;
    $("sendBtn").disabled = false;
    save(); renderAll();
  }
}

// ---------- export ----------
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportMd() {
  const c = currentChat();
  const md = ["# " + c.title, ""];
  for (const m of c.messages) {
    md.push("**" + (m.role === "user" ? "You" : "Hearth" + (m.model ? " (" + m.model + ")" : "")) + ":**", "", textOf(m.content), "");
  }
  download("hearth-conversation.md", md.join("\n"), "text/markdown");
}
function exportJson() {
  download("hearth-conversation.json", JSON.stringify(currentChat(), null, 2), "application/json");
}

// ---------- wiring ----------
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("prompt").value.trim();
  if (!text && !pendingImage) return;
  $("prompt").value = "";
  send(text);
});
$("prompt").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("composer").requestSubmit(); }
});
$("stopBtn").addEventListener("click", () => controller && controller.abort());
$("newChat").addEventListener("click", () => {
  const c = { id: uid(), title: "New conversation", messages: [], updated: Date.now() };
  state.chats.unshift(c); state.currentId = c.id; save(); renderAll(); $("prompt").focus();
});
$("docFile").addEventListener("change", (e) => { addDocs([...e.target.files]); e.target.value = ""; });
$("imgFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (f) setPendingImage(await prepareImage(f));
  e.target.value = "";
});
$("persona").addEventListener("change", () => {
  state.persona = $("persona").value;
  if (state.persona !== "custom") { state.systemPrompt = PERSONAS[state.persona]; $("systemPrompt").value = state.systemPrompt; }
  save();
});
$("systemPrompt").addEventListener("input", () => { state.systemPrompt = $("systemPrompt").value; state.persona = "custom"; $("persona").value = "custom"; save(); });
$("temperature").addEventListener("input", () => { $("tempOut").textContent = $("temperature").value; state.temperature = Number($("temperature").value); save(); });
$("model").addEventListener("change", () => { state.model = $("model").value; save(); updateModelNote(); });
$("customModel").addEventListener("input", updateModelNote);
$("exportMd").addEventListener("click", exportMd);
$("exportJson").addEventListener("click", exportJson);

$("persona").value = state.persona || "helper";
$("systemPrompt").value = state.systemPrompt ?? PERSONAS.helper;
$("temperature").value = state.temperature ?? 0.6;
$("tempOut").textContent = $("temperature").value;

renderAll();
refreshStatus();
loadModels();
