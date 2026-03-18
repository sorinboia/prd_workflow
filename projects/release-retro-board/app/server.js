import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataFile = path.join(__dirname, "data", "items.json");
const publicDir = path.join(__dirname, "public");
const port = Number(process.env.PORT || 4310);

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function sendText(response, statusCode, body, contentType = "text/plain; charset=utf-8") {
  response.writeHead(statusCode, { "Content-Type": contentType });
  response.end(body);
}

async function loadItems() {
  const raw = await readFile(dataFile, "utf8");
  return JSON.parse(raw).map(normalizeStoredItem);
}

async function saveItems(items) {
  await writeFile(dataFile, `${JSON.stringify(items, null, 2)}\n`, "utf8");
}

function validateItem(body) {
  if (!body || typeof body !== "object") {
    return "Request body must be a JSON object.";
  }
  if (typeof body.title !== "string" || !body.title.trim()) {
    return "title is required.";
  }
  if (typeof body.category !== "string" || !body.category.trim()) {
    return "category is required.";
  }
  if (!["open", "investigate", "resolved"].includes(body.status)) {
    return "status must be open, investigate, or resolved.";
  }
  if (typeof body.owner !== "string") {
    return "owner is required.";
  }
  if (!["process", "tooling", "communication"].includes(body.theme)) {
    return "theme must be process, tooling, or communication.";
  }
  return null;
}

function normalizeStoredItem(item) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    status: item.status,
    owner: typeof item.owner === "string" ? item.owner : "",
    theme: typeof item.theme === "string" ? item.theme : "process",
    createdAt: item.createdAt
  };
}

function normalizeNewItem(body) {
  return {
    id: `retro-${Date.now()}`,
    title: body.title.trim(),
    category: body.category.trim(),
    status: body.status,
    owner: body.owner.trim(),
    theme: body.theme,
    createdAt: new Date().toISOString()
  };
}

async function serveStatic(requestPath, response) {
  const cleanPath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.join(publicDir, cleanPath);
  const extension = path.extname(filePath);
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8"
  };

  try {
    const content = await readFile(filePath);
    sendText(response, 200, content, contentTypes[extension] || "application/octet-stream");
  } catch {
    sendJson(response, 404, { error: "Not found" });
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (request.method === "GET" && url.pathname === "/api/items") {
    const items = await loadItems();
    return sendJson(response, 200, { items });
  }

  if (request.method === "POST" && url.pathname === "/api/items") {
    let rawBody = "";
    request.on("data", (chunk) => {
      rawBody += chunk;
    });

    request.on("end", async () => {
      try {
        const body = JSON.parse(rawBody || "{}");
        const validationError = validateItem(body);
        if (validationError) {
          return sendJson(response, 400, { error: validationError });
        }

        const items = await loadItems();
        const item = normalizeNewItem(body);
        items.unshift(item);
        await saveItems(items);
        return sendJson(response, 201, { item });
      } catch (error) {
        return sendJson(response, 400, { error: "Invalid JSON body." });
      }
    });
    return;
  }

  if (request.method === "GET") {
    return serveStatic(url.pathname, response);
  }

  sendJson(response, 405, { error: "Method not allowed" });
});

server.listen(port, () => {
  console.log(`Release Retro Board running at http://localhost:${port}`);
});
