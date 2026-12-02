import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".mp4": "video/mp4", ".ico": "image/x-icon", ".vcf": "text/vcard",
};

export async function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    try {
      if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405).end(); return; }
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      if (pathname.split("/").some(part => part.startsWith(".") || part === "node_modules")) {
        res.writeHead(404).end(); return;
      }
      let file = resolve(root, "." + pathname);
      const rel = relative(root, file);
      if (rel.startsWith("..") || isAbsolute(rel)) { res.writeHead(404).end(); return; }
      if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
      const info = await stat(file);
      if (!info.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream", "Content-Length": info.size });
      if (req.method === "HEAD") res.end(); else createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
  await new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", done);
  });
  return { server, url: "http://127.0.0.1:" + server.address().port };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startServer(Number(process.env.PORT || 8787));
  console.log(url);
}
