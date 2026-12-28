import test from "node:test";
import assert from "node:assert/strict";
import { createServer, DEFAULT_BASE_URL } from "../server.mjs";
import { startMockTokenFactory } from "./mock-token-factory.mjs";

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve("http://127.0.0.1:" + server.address().port)));
}
function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test("default upstream is Nebius Token Factory directly", () => {
  assert.equal(DEFAULT_BASE_URL, "https://api.tokenfactory.nebius.com/v1/");
});

test("serves the UI and reports health without a key", async () => {
  delete process.env.NEBIUS_API_KEY;
  const s = createServer();
  const url = await listen(s);
  try {
    const page = await fetch(url + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Hearth/);
    const h = await (await fetch(url + "/api/health")).json();
    assert.equal(h.keyConfigured, false);
    assert.equal(h.provider, "Nebius Token Factory");
    const chat = await fetch(url + "/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
    assert.equal(chat.status, 503);
    assert.equal((await chat.json()).code, "no_key");
  } finally {
    await close(s);
  }
});

test("blocks path traversal", async () => {
  const s = createServer();
  const url = await listen(s);
  try {
    const r = await fetch(url + "/..%2fserver.mjs");
    assert.ok(r.status === 403 || r.status === 404);
  } finally {
    await close(s);
  }
});

test("streams a chat completion through to the Token Factory API with the bearer key", async () => {
  const mock = await startMockTokenFactory();
  process.env.NEBIUS_API_KEY = "test-key";
  process.env.NEBIUS_BASE_URL = mock.baseUrl;
  const s = createServer();
  const url = await listen(s);
  try {
    const r = await fetch(url + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "nvidia/Nemotron-3.5-Super-VL",
        messages: [
          { role: "system", content: "Be brief." },
          { role: "user", content: [{ type: "text", text: "What is this?" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
        ],
      }),
    });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/event-stream/);
    assert.equal(r.headers.get("x-hearth-provider"), "nebius-token-factory");
    const text = await r.text();
    const content = text
      .split("\n")
      .filter((l) => l.startsWith("data:") && !l.includes("[DONE]"))
      .map((l) => JSON.parse(l.slice(5)).choices?.[0]?.delta?.content || "")
      .join("");
    assert.equal(content, "Hello from the mock model.");
    assert.equal(mock.seen.length, 1);
    assert.equal(mock.seen[0].body.model, "nvidia/Nemotron-3.5-Super-VL");
    assert.equal(mock.seen[0].body.stream, true);
    assert.equal(mock.seen[0].body.messages[1].content[1].type, "image_url");

    const models = await (await fetch(url + "/api/models")).json();
    assert.ok(models.live.includes("nvidia/Nemotron-3.5-Super-VL"));
  } finally {
    await close(s);
    await close(mock.server);
    delete process.env.NEBIUS_API_KEY;
    delete process.env.NEBIUS_BASE_URL;
  }
});

test("passes upstream errors back with detail", async () => {
  const mock = await startMockTokenFactory();
  process.env.NEBIUS_API_KEY = "test-key";
  process.env.NEBIUS_BASE_URL = mock.baseUrl;
  const s = createServer();
  const url = await listen(s);
  try {
    const r = await fetch(url + "/api/chat", { method: "POST", body: JSON.stringify({ model: "does/not-exist", messages: [{ role: "user", content: "hi" }] }) });
    assert.equal(r.status, 404);
    assert.match((await r.json()).detail, /Model not found/);
    const bad = await fetch(url + "/api/chat", { method: "POST", body: JSON.stringify({ messages: [] }) });
    assert.equal(bad.status, 400);
  } finally {
    await close(s);
    await close(mock.server);
    delete process.env.NEBIUS_API_KEY;
    delete process.env.NEBIUS_BASE_URL;
  }
});

test("wrong key is reported as 401", async () => {
  const mock = await startMockTokenFactory();
  process.env.NEBIUS_API_KEY = "wrong";
  process.env.NEBIUS_BASE_URL = mock.baseUrl;
  const s = createServer();
  const url = await listen(s);
  try {
    const r = await fetch(url + "/api/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
    assert.equal(r.status, 401);
  } finally {
    await close(s);
    await close(mock.server);
    delete process.env.NEBIUS_API_KEY;
    delete process.env.NEBIUS_BASE_URL;
  }
});
