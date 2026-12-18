
import { createServer } from "http";

const candles = new Map();
const MAX_CANDLES = 500;

const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Bridge-Key");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.url === "/health" && req.method === "GET") {
    return res.end(JSON.stringify({
      status: "running",
      pairs: candles.size
    }));
  }

  // Public candle reading
  if (req.url.startsWith("/candles") && req.method === "GET") {
    const url = new URL(req.url, "http://localhost");
    const activeId = url.searchParams.get("active_id");
    const size = url.searchParams.get("size");

    if (!activeId || !size) {
      return res.end(JSON.stringify({
        pairs: [...candles.keys()]
      }));
    }

    const pairKey = `${Number(activeId)}_${Number(size)}`;

    return res.end(JSON.stringify({
      candles: candles.get(pairKey) || []
    }));
  }

  // Protected candle ingestion
  if (req.url === "/bridge/candle" && req.method === "POST") {
    const key = process.env.BRIDGE_INGEST_KEY;

    if (!key) {
      res.writeHead(503);
      return res.end(JSON.stringify({ error: "Not configured" }));
    }

    if (req.headers["x-bridge-key"] !== key) {
      res.writeHead(401);
      return res.end(JSON.stringify({ error: "Unauthorized" }));
    }

    try {
      let body = "";

      for await (const chunk of req) {
        body += chunk;

        if (body.length > 1000000) {
          res.writeHead(413);
          return res.end(JSON.stringify({ error: "Too large" }));
        }
      }

      const candle = JSON.parse(body);

      if (
        !candle ||
        typeof candle !== "object" ||
        !Number.isFinite(Number(candle.active_id)) ||
        !Number.isFinite(Number(candle.size)) ||
        !Number.isFinite(Number(candle.from)) ||
        !Number.isFinite(Number(candle.close))
      ) {
        throw new Error("Invalid candle");
      }

      const pairKey = `${Number(candle.active_id)}_${Number(candle.size)}`;

      if (!candles.has(pairKey)) {
        candles.set(pairKey, []);
      }

      const history = candles.get(pairKey);

      const existing = history.findIndex(
        item => item.id === candle.id && item.from === candle.from
      );

      if (existing >= 0) {
        history[existing] = candle;
      } else {
        history.push(candle);
      }

      if (history.length > MAX_CANDLES) {
        history.splice(0, history.length - MAX_CANDLES);
      }

      console.log("Candle received:", pairKey);

      return res.end(JSON.stringify({
        received: true,
        saved: history.length
      }));

    } catch {
      res.writeHead(400);
      return res.end(JSON.stringify({ error: "Invalid candle" }));
    }
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(process.env.PORT || 3000, "0.0.0.0", () => {
  console.log("Server running on port", process.env.PORT || 3000);
});
