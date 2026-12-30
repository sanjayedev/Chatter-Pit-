import express from "express";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachRealtime } from "./realtime.js";

const PORT = Number(process.env.CHATTER_PIT_PORT || process.env.PORT || 3001);

const app = express();
const httpServer = createServer(app);
attachRealtime(httpServer, process.env.CHATTER_PIT_DB || ":memory:");

const __dirname = dirname(fileURLToPath(import.meta.url));
const distPath = join(__dirname, "..", "dist");
const indexPath = join(distPath, "index.html");

app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

if (existsSync(indexPath)) {
  app.use(express.static(distPath));

  app.use((request, response, next) => {
    if (request.method !== "GET" || !request.accepts("html")) {
      next();
      return;
    }

    response.sendFile(indexPath);
  });
}

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(
    `Chatter Pit realtime server running on http://localhost:${PORT}`
  );
});
