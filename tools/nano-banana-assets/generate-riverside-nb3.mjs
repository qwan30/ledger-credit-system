import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "../..");
const SPEC_PATH = path.join(SCRIPT_DIR, "assets-spec.json");

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    force: false,
    only: null,
    ids: null,
    concurrency: 3,
    provider: "auto",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--only") opts.only = new Set((argv[++i] || "").split(",").filter(Boolean));
    else if (arg === "--ids") opts.ids = new Set((argv[++i] || "").split(",").filter(Boolean));
    else if (arg === "--concurrency") opts.concurrency = Math.max(1, Number(argv[++i]) || 3);
    else if (arg === "--provider") opts.provider = argv[++i] || "auto";
  }
  return opts;
}

function resolveRefPath(refValue) {
  return path.isAbsolute(refValue) ? refValue : path.resolve(REPO_ROOT, refValue);
}

function mimeFromExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

async function generateViaGeminiDirect(item, refPaths, model, apiKey) {
  const input = refPaths.map((p) => ({
    type: "image",
    mime_type: mimeFromExt(p),
    data: fs.readFileSync(p).toString("base64"),
  }));
  input.push({ type: "text", text: item.prompt });

  const body = {
    model,
    input,
    response_modalities: ["image"],
    generation_config: { thinking_level: "medium" },
    response_format: {
      type: "image",
      aspect_ratio: item.aspectRatio || "1:1",
      image_size: item.imageSize || "1K",
      background: item.background || "auto",
      mime_type: "image/png",
    },
    store: false,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300_000);
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${text.slice(0, 400)}`);
    const json = JSON.parse(text);

    let b64 = json.output_image?.data || null;
    if (!b64 && Array.isArray(json.steps)) {
      for (const step of json.steps) {
        if (step.type !== "model_output" || !Array.isArray(step.content)) continue;
        for (const c of step.content) {
          if (c.type === "image" && c.data) b64 = c.data;
        }
      }
    }
    if (!b64) throw new Error(`Gemini response missing image data: ${text.slice(0, 300)}`);
    return Buffer.from(b64, "base64");
  } finally {
    clearTimeout(timer);
  }
}

async function generateViaOpenRouter(item, refPaths, model, apiKey) {
  const content = refPaths.map((p) => ({
    type: "image_url",
    image_url: { url: `data:${mimeFromExt(p)};base64,${fs.readFileSync(p).toString("base64")}` },
  }));
  content.push({ type: "text", text: item.prompt });

  const body = {
    model,
    modalities: ["image", "text"],
    image_config: {
      aspect_ratio: item.aspectRatio || "1:1",
      image_size: item.imageSize || "1K",
    },
    messages: [{ role: "user", content }],
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300_000);
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${text.slice(0, 400)}`);
    const json = JSON.parse(text);
    const msg = json.choices?.[0]?.message;
    const dataUrl = msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url;
    if (!dataUrl || !dataUrl.includes(",")) {
      throw new Error(`OpenRouter response missing image payload: ${text.slice(0, 300)}`);
    }
    return Buffer.from(dataUrl.split(",")[1], "base64");
  } finally {
    clearTimeout(timer);
  }
}

async function runWithRetries(fn, label, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const nonRetryable = /HTTP 400|HTTP 401|HTTP 403/.test(err.message);
      if (nonRetryable || attempt === retries) throw err;
      const waitMs = Math.min(3000 * 2 ** (attempt - 1), 20_000);
      console.warn(`[retry ${attempt}/${retries}] ${label}: ${err.message}`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const spec = JSON.parse(fs.readFileSync(SPEC_PATH, "utf8"));
  const outRoot = path.resolve(REPO_ROOT, spec.outputRoot);

  const resolvedRefs = {};
  for (const [key, val] of Object.entries(spec.references)) {
    const abs = resolveRefPath(val);
    if (!fs.existsSync(abs)) {
      console.error(`Missing reference [${key}]: ${abs}`);
      process.exit(2);
    }
    resolvedRefs[key] = abs;
  }

  const queue = spec.assets.filter((item) => {
    if (opts.only && !opts.only.has(item.group)) return false;
    if (opts.ids && !opts.ids.has(item.id)) return false;
    return true;
  });

  if (opts.dryRun) {
    const byGroup = {};
    for (const item of queue) {
      const outPath = path.join(outRoot, item.out);
      const exists = fs.existsSync(outPath);
      byGroup[item.group] = (byGroup[item.group] || 0) + 1;
      console.log(
        `${exists ? "[EXISTS]" : "[PENDING]"} ${item.group.padEnd(10)} ${item.id.padEnd(28)} ${item.aspectRatio} ${item.imageSize} ${item.background} -> ${item.out}`
      );
    }
    console.log(`DRY_RUN_OK total=${queue.length} refs=${Object.keys(resolvedRefs).length} groups=${JSON.stringify(byGroup)}`);
    return;
  }

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const openRouterKey = process.env.OPENROUTER_API_KEY || "";
  let provider = opts.provider;
  if (provider === "auto") {
    provider = geminiKey ? "gemini" : openRouterKey ? "openrouter" : "";
  }
  if (!provider || (provider === "gemini" && !geminiKey) || (provider === "openrouter" && !openRouterKey)) {
    console.error("Set a valid GEMINI_API_KEY (recommended for Nano Banana 3 alpha PNG) or OPENROUTER_API_KEY.");
    process.exit(3);
  }

  let cursor = 0;
  const results = [];
  const failures = [];

  async function worker() {
    while (cursor < queue.length) {
      const item = queue[cursor++];
      const outPath = path.join(outRoot, item.out);
      if (!opts.force && fs.existsSync(outPath)) {
        results.push({ id: item.id, status: "skipped", out: item.out, sha256: sha256File(outPath) });
        continue;
      }
      const refPaths = (item.refs || []).map((k) => resolvedRefs[k]);
      const t0 = Date.now();
      try {
        const buf = await runWithRetries(
          () =>
            provider === "gemini"
              ? generateViaGeminiDirect(item, refPaths, spec.model, geminiKey)
              : generateViaOpenRouter(item, refPaths, spec.openRouterModel, openRouterKey),
          item.id
        );
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        const hash = sha256File(outPath);
        console.log(`[OK] ${item.id} (${buf.length} B, ${Date.now() - t0} ms) -> ${item.out}`);
        results.push({ id: item.id, status: "generated", out: item.out, bytes: buf.length, sha256: hash, model: spec.model });
      } catch (err) {
        console.error(`[FAIL] ${item.id}: ${err.message}`);
        failures.push({ id: item.id, error: err.message });
      }
    }
  }

  await Promise.all(Array.from({ length: opts.concurrency }, () => worker()));

  const manifestPath = path.join(outRoot, "asset-manifest.json");
  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), model: spec.model, provider, results, failures }, null, 2)
  );
  console.log(`DONE ok=${results.length} failed=${failures.length} manifest=${manifestPath}`);
  if (failures.length > 0) process.exit(1);
}

main();
