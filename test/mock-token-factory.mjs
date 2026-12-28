// Local stand-in for the Nebius Token Factory API, used only by the test suite.
// It speaks the same OpenAI-compatible streaming format and checks the bearer key.
import http from "node:http";

export function startMockTokenFactory({ expectedKey = "test-key" } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    const auth = req.headers.authorization || "";
    if (auth !== "Bearer " + expectedKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ detail: "Couldn't authenticate" }));
    }
    if (req.method === "GET" && req.url.endsWith("/models")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ data: [{ id: "nvidia/Nemotron-3.5-Super-VL" }, { id: "deepseek-ai/DeepSeek-R1-0528" }] }));
    }
    if (req.method === "POST" && req.url.endsWith("/chat/completions")) {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = JSON.parse(body);
        seen.push({ url: req.url, body: parsed });
        if (parsed.model === "does/not-exist") {
          res.writeHead(404, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ detail: "Model not found" }));
        }
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        const words = ["Hello", " from", " the", " mock", " model."];
        for (const w of words) {
          res.write("data: " + JSON.stringify({ choices: [{ delta: { content: w } }] }) + "\n\n");
        }
        res.write("data: " + JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5 } }) + "\n\n");
        res.write("data: [DONE]\n\n");
        res.end();
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, seen, baseUrl: "http://127.0.0.1:" + port + "/v1/" });
    });
  });
}
