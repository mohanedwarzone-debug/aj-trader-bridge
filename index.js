import { createServer } from "http";

const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");

  if (req.url === "/health" && req.method === "GET") {
    return res.end(JSON.stringify({ status: "running" }));
  }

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

      if (!candle || typeof candle !== "object") {
        throw new Error("Invalid data");
      }

      console.log("Candle received");

      return res.end(JSON.stringify({ received: true }));
    } catch {
      res.writeHead(400);
      return res.end(JSON.stringify({ error: "Invalid JSON" }));
    }
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(process.env.PORT || 3000, "0.0.0.0");
