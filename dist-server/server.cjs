var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_multer = __toESM(require("multer"), 1);
var import_dotenv = __toESM(require("dotenv"), 1);
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_crypto = __toESM(require("node:crypto"), 1);
var import_node_stream = require("node:stream");
var import_path = __toESM(require("path"), 1);
var import_vite = require("vite");
import_dotenv.default.config({ path: ".env.local", quiet: true });
import_dotenv.default.config({ quiet: true });
var __dirname = process.cwd();
function envPort(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= 65535 ? n : fallback;
}
var PORT = envPort(process.env.PORT, 3e3);
var IS_PROD = process.env.NODE_ENV === "production";
var ELECTRON_PORT = envPort(process.env.ASTRA_ELECTRON_PORT, 4310);
var ALLOWED_CORS_PORTS = /* @__PURE__ */ new Set([String(PORT), String(ELECTRON_PORT)]);
function isAllowedLocalOrigin(origin) {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password || parsed.pathname !== "/") return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    return ALLOWED_CORS_PORTS.has(parsed.port);
  } catch {
    return false;
  }
}
function isLoopbackRequest(req) {
  const raw = String(req.socket?.remoteAddress || req.ip || "");
  const ip = raw.replace(/^::ffff:/, "");
  return ip === "::1" || ip === "127.0.0.1" || ip.startsWith("127.");
}
function isLanBlockedEndpoint(req) {
  const route = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
  if (route === "/api/astradrive" || route.startsWith("/api/astradrive/")) return true;
  if (route === "/api/discord/webhook" || route === "/api/discord/message" || route === "/api/discord/ping" || route === "/api/discord/download") return true;
  if (route === "/api/discord/bot" || route.startsWith("/api/discord/bot/")) return true;
  if (route === "/api/shares" && req.method !== "GET") return true;
  if (/^\/api\/shares\/[^/]+$/.test(route) && req.method !== "GET") return true;
  return false;
}
var DATA_DIR = process.env.ASTRA_DATA_DIR ? import_path.default.resolve(process.env.ASTRA_DATA_DIR) : import_path.default.resolve(__dirname, ".astra-data");
import_dotenv.default.config({ path: import_path.default.join(DATA_DIR, ".env.local"), quiet: true });
var ACCOUNTS_FILE = import_path.default.join(DATA_DIR, "accounts.json");
var BOT_TOKEN = String(process.env.DISCORD_BOT_TOKEN || "").trim();
var ADMIN_EMAIL = String(process.env.ASTRA_ADMIN_EMAIL || "").trim().toLowerCase();
var ADMIN_SETUP_KEY = String(process.env.ASTRA_ADMIN_SETUP_KEY || "").trim();
var normalizeWebhookEnv = (value) => sanitizeWebhookUrl(String(value || ""));
var ACCOUNTS_WEBHOOK_URL = normalizeWebhookEnv(
  process.env.ASTRA_ACCOUNTS_WEBHOOK_URL || process.env.VITE_ASTRA_WEBHOOK_URL || ""
);
var PATO_WEBHOOK_URL = normalizeWebhookEnv(process.env.ASTRA_PATO_WEBHOOK_URL || "");
var ACCOUNTS_CHANNEL_NAME = "CUENTAS-Disbox";
var PATO_CHANNEL_NAME = "Cuentas de Disbox - Pato Maker";
function ensureDataDir() {
  if (!import_node_fs.default.existsSync(DATA_DIR)) import_node_fs.default.mkdirSync(DATA_DIR, { recursive: true });
}
function readAccountsDb() {
  ensureDataDir();
  if (!import_node_fs.default.existsSync(ACCOUNTS_FILE)) return { accounts: [] };
  try {
    const parsed = JSON.parse(import_node_fs.default.readFileSync(ACCOUNTS_FILE, "utf8"));
    if (parsed && Array.isArray(parsed.accounts) && parsed.accounts.every(
      (a) => a && typeof a === "object" && typeof a.accountId === "string" && Array.isArray(a.sessions)
    )) return parsed;
    throw new Error("Forma de accounts.json no v\xE1lida.");
  } catch {
    const backup = `${ACCOUNTS_FILE}.corrupt-${Date.now()}`;
    try {
      import_node_fs.default.copyFileSync(ACCOUNTS_FILE, backup);
    } catch {
    }
    console.error(`[Astra] accounts.json no v\xE1lido; copia de emergencia en ${backup}`);
  }
  return { accounts: [] };
}
var ACCOUNTS_DB_MAX_BYTES = 16 * 1024 * 1024;
function writeAccountsDb(db) {
  ensureDataDir();
  const serialized = JSON.stringify(db, null, 2);
  if (Buffer.byteLength(serialized, "utf8") > ACCOUNTS_DB_MAX_BYTES) {
    const err = new Error("El almacenamiento de cuentas supera el l\xEDmite seguro (16 MB).");
    err.status = 413;
    throw err;
  }
  const tmp = `${ACCOUNTS_FILE}.${process.pid}.${import_node_crypto.default.randomBytes(6).toString("hex")}.tmp`;
  import_node_fs.default.writeFileSync(tmp, serialized);
  import_node_fs.default.renameSync(tmp, ACCOUNTS_FILE);
}
var REGISTER_WINDOW_MS = 10 * 60 * 1e3;
var REGISTER_MAX_PER_IP = 10;
var registerAttempts = /* @__PURE__ */ new Map();
function allowRegisterAttempt(ip) {
  const now = Date.now();
  for (const [key, value] of registerAttempts) {
    if (value.resetAt <= now) registerAttempts.delete(key);
  }
  const entry = registerAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    registerAttempts.set(ip, { count: 1, resetAt: now + REGISTER_WINDOW_MS });
    return true;
  }
  if (entry.count >= REGISTER_MAX_PER_IP) return false;
  entry.count += 1;
  return true;
}
var LOGIN_WINDOW_MS = 10 * 60 * 1e3;
var LOGIN_MAX_PER_IP = 30;
var loginAttempts = /* @__PURE__ */ new Map();
function allowLoginAttempt(ip) {
  const now = Date.now();
  for (const [key, value] of loginAttempts) {
    if (value.resetAt <= now) loginAttempts.delete(key);
  }
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  if (entry.count >= LOGIN_MAX_PER_IP) return false;
  entry.count += 1;
  return true;
}
var MIRROR_WINDOW_MS = 60 * 60 * 1e3;
var MIRROR_MAX_PER_ACCOUNT = 5;
var mirrorPublishes = /* @__PURE__ */ new Map();
function allowMirrorPublish(accountId) {
  const now = Date.now();
  for (const [key, value] of mirrorPublishes) {
    if (value.resetAt <= now) mirrorPublishes.delete(key);
  }
  const entry = mirrorPublishes.get(accountId);
  if (!entry || entry.resetAt <= now) {
    mirrorPublishes.set(accountId, { count: 1, resetAt: now + MIRROR_WINDOW_MS });
    return true;
  }
  if (entry.count >= MIRROR_MAX_PER_ACCOUNT) return false;
  entry.count += 1;
  return true;
}
var EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
function isValidEmail(value) {
  return value.length <= 200 && !value.includes("..") && EMAIL_RE.test(value);
}
function safeSecretEqual(actual, expected) {
  if (!actual || !expected) return false;
  const a = import_node_crypto.default.createHash("sha256").update(actual).digest();
  const b = import_node_crypto.default.createHash("sha256").update(expected).digest();
  return import_node_crypto.default.timingSafeEqual(a, b);
}
function hashPin(pin, salt) {
  const usedSalt = salt || import_node_crypto.default.randomBytes(16).toString("hex");
  return { salt: usedSalt, hash: import_node_crypto.default.scryptSync(pin, usedSalt, 32).toString("hex") };
}
function verifyPin(pin, salt, expectedHash) {
  const derived = import_node_crypto.default.scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHash, "hex");
  return derived.length === expected.length && import_node_crypto.default.timingSafeEqual(derived, expected);
}
function generateSyncCode(accounts) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const used = new Set(accounts.map((a) => a.syncCode.toUpperCase()));
  for (let i = 0; i < 50; i++) {
    let code = "AST-";
    for (let j = 0; j < 6; j++) code += chars[import_node_crypto.default.randomInt(0, chars.length)];
    if (!used.has(code)) return code;
  }
  return "AST-" + import_node_crypto.default.randomBytes(4).toString("hex").toUpperCase();
}
function getAuthToken(req) {
  const header = String(req.header("authorization") || "");
  if (/^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, "").trim();
  return String(req.header("x-astra-token") || req.body?.token || "").trim();
}
function hasAdminPrivileges(account) {
  if (account.isAdmin !== true) return false;
  return ADMIN_SETUP_KEY ? account.adminGrantedBy === "setup-key" : account.adminGrantedBy === "setup-key" || account.adminGrantedBy === "local";
}
function publicSession(account, token) {
  return {
    token,
    accountId: account.accountId,
    email: account.email,
    username: account.username,
    syncCode: account.syncCode,
    isAdmin: hasAdminPrivileges(account),
    createdAt: account.createdAt,
    lastSyncedAt: account.lastSyncedAt
  };
}
function str(value, max = 2e3) {
  return String(value ?? "").slice(0, max);
}
function cleanMessageIds(value, max = 200) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item, 32)).filter((id) => /^\d{15,22}$/.test(id)).slice(0, max);
}
function cleanOptionalWebhookUrl(value) {
  const url = sanitizeWebhookUrl(str(value, 500));
  return isValidDiscordWebhook(url) ? url : null;
}
var WORKSPACE_MAX_BYTES = 1.5 * 1024 * 1024;
var WS_MAX_FILES = 500;
var WS_MAX_FOLDERS = 500;
var WS_MAX_ACTIVITIES = 200;
var WS_MAX_CHUNKS = 500;
var WS_MAX_FILE_BYTES = 550 * 1024 * 1024;
function finiteNumber(value, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
}
var MAX_CLIENT_CLOCK_SKEW_MS = 5 * 60 * 1e3;
function boundedTimestamp(value) {
  return Math.min(finiteNumber(value), Date.now() + MAX_CLIENT_CLOCK_SKEW_MS);
}
function errorStatus(err, fallback = 500) {
  return Number.isInteger(err?.status) ? err.status : fallback;
}
function cleanHash(value) {
  const hash = str(value, 64).toLowerCase();
  return /^[a-f0-9]{64}$/.test(hash) ? hash : "";
}
function cleanAttachmentUrl(value) {
  const url = str(value, 1024);
  return url.startsWith("https://") || url.startsWith("local-node://") ? url : "";
}
var SETTINGS_MAX_BYTES = 256 * 1024;
var SERVERS_MAX_BYTES = 1024 * 1024;
var CLOUD_JSON_MAX_DEPTH = 12;
var CLOUD_JSON_MAX_NODES = 2e4;
function cloudLimitError(label) {
  const err = new Error(`${label} supera el tama\xF1o o profundidad permitidos.`);
  err.status = 413;
  throw err;
}
function assertJsonBytes(value, maxBytes, label) {
  let json;
  try {
    json = JSON.stringify(value);
  } catch {
    cloudLimitError(label);
  }
  if (!json || Buffer.byteLength(json, "utf8") > maxBytes) cloudLimitError(label);
}
function boundedJsonClone(value, label) {
  let nodes = 0;
  const clone = (input, depth) => {
    if (++nodes > CLOUD_JSON_MAX_NODES || depth > CLOUD_JSON_MAX_DEPTH) cloudLimitError(label);
    if (Array.isArray(input)) {
      if (input.length > 500) cloudLimitError(label);
      return input.map((item) => clone(item, depth + 1));
    }
    if (input && typeof input === "object") {
      const out = {};
      const entries = Object.entries(input);
      if (entries.length > 200) cloudLimitError(label);
      for (const [key, item] of entries) {
        if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
        out[key] = key === "webhookUrl" ? cleanOptionalWebhookUrl(item) || "" : clone(item, depth + 1);
      }
      return out;
    }
    if (input === null || ["string", "number", "boolean"].includes(typeof input)) return input;
    return void 0;
  };
  return clone(value, 0);
}
function sanitizeServers(raw) {
  if (raw === void 0) return [];
  if (!Array.isArray(raw)) cloudLimitError("La lista de servidores");
  const servers = raw.slice(0, 200).map((s) => ({
    id: str(s?.id, 80),
    name: str(s?.name, 200),
    iconUrl: s?.iconUrl ? str(s.iconUrl, 500) : "",
    color: str(s?.color, 40),
    tier: finiteNumber(s?.tier, 3),
    maxChunkSizeMb: finiteNumber(s?.maxChunkSizeMb, 500),
    createdAt: finiteNumber(s?.createdAt),
    channels: (Array.isArray(s?.channels) ? s.channels : []).slice(0, 200).map((c) => ({
      id: str(c?.id, 80),
      name: str(c?.name, 200),
      // Los IDs de mensaje y metadatos de salud se conservan; la URL se sanea.
      webhookUrl: cleanOptionalWebhookUrl(c?.webhookUrl) || "",
      category: str(c?.category, 40),
      isSimulated: Boolean(c?.isSimulated),
      status: str(c?.status, 20),
      lastPingMs: c?.lastPingMs ? finiteNumber(c.lastPingMs) : 0,
      lastCheckedAt: c?.lastCheckedAt ? finiteNumber(c.lastCheckedAt) : 0,
      lastError: c?.lastError ? str(c.lastError, 300) : "",
      rateLimitHits: c?.rateLimitHits ? finiteNumber(c.rateLimitHits) : 0,
      lastRateLimitAt: c?.lastRateLimitAt ? finiteNumber(c.lastRateLimitAt) : 0,
      lastRetryAfterMs: c?.lastRetryAfterMs ? finiteNumber(c.lastRetryAfterMs) : 0,
      rateLimitRemaining: c?.rateLimitRemaining ? finiteNumber(c.rateLimitRemaining) : 0,
      rateLimitLimit: c?.rateLimitLimit ? finiteNumber(c.rateLimitLimit) : 0,
      totalChunksStored: finiteNumber(c?.totalChunksStored),
      totalBytesStored: finiteNumber(c?.totalBytesStored)
    }))
  }));
  assertJsonBytes(servers, SERVERS_MAX_BYTES, "La lista de servidores");
  return servers;
}
function cleanWorkspaceChunk(chunk) {
  return {
    chunkIndex: finiteNumber(chunk?.chunkIndex, WS_MAX_CHUNKS * 10),
    totalChunks: finiteNumber(chunk?.totalChunks, WS_MAX_CHUNKS * 10),
    byteStart: finiteNumber(chunk?.byteStart, WS_MAX_FILE_BYTES),
    byteEnd: finiteNumber(chunk?.byteEnd, WS_MAX_FILE_BYTES),
    sizeBytes: finiteNumber(chunk?.sizeBytes, WS_MAX_FILE_BYTES),
    hashSha256: cleanHash(chunk?.hashSha256),
    serverId: str(chunk?.serverId, 80),
    serverName: str(chunk?.serverName, 120),
    channelId: str(chunk?.channelId, 80),
    channelName: str(chunk?.channelName, 120),
    // Sin este campo, borrado/renovación/compartir fallan tras restaurar la copia.
    webhookUrl: cleanOptionalWebhookUrl(chunk?.webhookUrl) || "",
    fileId: chunk?.fileId ? str(chunk.fileId, 80) : "",
    simulatedDataKey: chunk?.simulatedDataKey ? str(chunk.simulatedDataKey, 300) : "",
    discordMessageId: cleanMessageIds([chunk?.discordMessageId], 1)[0] || "",
    discordAttachmentUrl: cleanAttachmentUrl(chunk?.discordAttachmentUrl),
    status: chunk?.status === "missing" || chunk?.status === "corrupt" ? chunk.status : "stored"
  };
}
function sanitizeWorkspace(value) {
  if (!value || typeof value !== "object") return void 0;
  const files = (Array.isArray(value.files) ? value.files : []).slice(0, WS_MAX_FILES).map((file) => {
    const chunks = (Array.isArray(file?.chunks) ? file.chunks : []).slice(0, WS_MAX_CHUNKS).map(cleanWorkspaceChunk);
    const mirrorChunks = Array.isArray(file?.mirrorChunks) && file.mirrorChunks.length ? file.mirrorChunks.slice(0, WS_MAX_CHUNKS).map(cleanWorkspaceChunk) : void 0;
    return {
      id: str(file?.id, 80),
      name: str(file?.name, 200),
      size: finiteNumber(file?.size, WS_MAX_FILE_BYTES * 1e3),
      mimeType: str(file?.mimeType, 120),
      extension: str(file?.extension, 16),
      folderId: file?.folderId ? str(file.folderId, 80) : null,
      createdAt: finiteNumber(file?.createdAt),
      updatedAt: boundedTimestamp(file?.updatedAt),
      isEncrypted: Boolean(file?.isEncrypted),
      encryptionIv: file?.encryptionIv ? str(file.encryptionIv, 64) : "",
      // Sin la sal, otro dispositivo no puede derivar la clave AES-GCM.
      encryptionSaltHex: file?.encryptionSaltHex ? str(file.encryptionSaltHex, 128) : "",
      isStarred: Boolean(file?.isStarred),
      lastOpenedAt: file?.lastOpenedAt ? finiteNumber(file.lastOpenedAt) : 0,
      deletedAt: file?.deletedAt ? finiteNumber(file.deletedAt) : null,
      previousFolderId: file?.previousFolderId ? str(file.previousFolderId, 80) : null,
      origin: file?.origin === "doc" || file?.origin === "sheet" ? file.origin : "upload",
      chunks,
      ...mirrorChunks ? { mirrorChunks } : {},
      tags: (Array.isArray(file?.tags) ? file.tags : []).slice(0, 20).map((tag) => str(tag, 60)),
      description: file?.description ? str(file.description, 300) : "",
      discordRecordMessageIds: cleanMessageIds(file?.discordRecordMessageIds, 20)
    };
  });
  const folders = (Array.isArray(value.folders) ? value.folders : []).slice(0, WS_MAX_FOLDERS).map((folder) => ({
    id: str(folder?.id, 80),
    name: str(folder?.name, 200),
    parentId: folder?.parentId ? str(folder.parentId, 80) : null,
    color: folder?.color ? str(folder.color, 40) : "",
    createdAt: finiteNumber(folder?.createdAt),
    deletedAt: folder?.deletedAt ? finiteNumber(folder.deletedAt) : null,
    previousParentId: folder?.previousParentId ? str(folder.previousParentId, 80) : null,
    discordRecordMessageId: cleanMessageIds([folder?.discordRecordMessageId], 1)[0] || ""
  }));
  const activities = (Array.isArray(value.activities) ? value.activities : []).slice(0, WS_MAX_ACTIVITIES).map((item) => ({
    id: str(item?.id, 80),
    type: str(item?.type, 30),
    title: str(item?.title, 200),
    description: str(item?.description, 300),
    timestamp: finiteNumber(item?.timestamp),
    fileName: item?.fileName ? str(item.fileName, 200) : "",
    fileSize: finiteNumber(item?.fileSize, WS_MAX_FILE_BYTES * 1e3),
    folderName: item?.folderName ? str(item.folderName, 200) : "",
    details: item?.details ? str(item.details, 300) : ""
  }));
  const workspace = {
    files,
    folders,
    activities,
    updatedAt: boundedTimestamp(value.updatedAt)
  };
  if (Buffer.byteLength(JSON.stringify(workspace), "utf8") > WORKSPACE_MAX_BYTES) {
    const err = new Error("El espacio de trabajo supera el l\xEDmite de 1,5 MB en la cuenta.");
    err.status = 413;
    throw err;
  }
  return workspace;
}
function sanitizeCloudSave(value) {
  const profile = value?.profile && typeof value.profile === "object" ? value.profile : {};
  const servers = sanitizeServers(value?.servers);
  const settings = boundedJsonClone(
    value?.settings && typeof value.settings === "object" ? value.settings : {},
    "Los ajustes"
  );
  assertJsonBytes(settings, SETTINGS_MAX_BYTES, "Los ajustes");
  const discordSync = value?.discordSync && typeof value.discordSync === "object" ? value.discordSync : {};
  const workspace = sanitizeWorkspace(value?.workspace);
  const save = {
    version: 1,
    profile: {
      displayName: str(profile.displayName, 80),
      handle: str(profile.handle, 40),
      avatar: str(profile.avatar, 8),
      bio: str(profile.bio, 300)
    },
    servers,
    settings,
    discordSync: {
      indexMessageId: cleanMessageIds([discordSync.indexMessageId], 1)[0] || "",
      indexPageMessageIds: cleanMessageIds(discordSync.indexPageMessageIds),
      primaryWebhookUrl: cleanOptionalWebhookUrl(discordSync.primaryWebhookUrl),
      status: str(discordSync.status, 40),
      lastSyncedAt: Number(discordSync.lastSyncedAt) || 0,
      lastError: str(discordSync.lastError, 300),
      syncedFilesCount: Number(discordSync.syncedFilesCount) || 0,
      syncedFoldersCount: Number(discordSync.syncedFoldersCount) || 0
    },
    syncedAt: boundedTimestamp(value?.syncedAt) || Date.now()
  };
  if (workspace) save.workspace = workspace;
  return save;
}
function hashSecret(value) {
  const raw = String(value ?? "");
  return raw ? import_node_crypto.default.createHash("sha256").update(raw).digest("hex") : "";
}
function saveSignature(save) {
  const canonical = {
    profile: save.profile,
    servers: save.servers.map((s) => ({
      id: s?.id,
      name: s?.name,
      tier: s?.tier,
      maxChunkSizeMb: s?.maxChunkSizeMb,
      channels: (Array.isArray(s?.channels) ? s.channels : []).map((c) => ({
        id: c?.id,
        name: c?.name,
        webhookUrlHash: hashSecret(c?.webhookUrl),
        category: c?.category,
        isSimulated: c?.isSimulated
      }))
    })),
    settings: save.settings,
    discordSync: { ...save.discordSync, primaryWebhookUrl: hashSecret(save.discordSync?.primaryWebhookUrl) },
    workspace: save.workspace || null
  };
  return import_node_crypto.default.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
function cloudSaveRevision(value) {
  const workspaceTs = boundedTimestamp(value?.workspace?.updatedAt);
  return workspaceTs > 0 ? workspaceTs : boundedTimestamp(value?.syncedAt);
}
function hasCloudSaveRevision(value) {
  return Boolean(value && typeof value === "object" && cloudSaveRevision(value) > 0);
}
var APP_DATA_KEY_RE = /^[a-z0-9_-]{1,40}$/i;
var APP_DATA_MAX_BYTES = 2 * 1024 * 1024;
var APP_DATA_MAX_PER_ACCOUNT = 50;
function normalizeAppKey(raw) {
  const key = String(raw || "").trim().toLowerCase();
  return APP_DATA_KEY_RE.test(key) ? key : null;
}
function appSignature(data) {
  return import_node_crypto.default.createHash("sha256").update(JSON.stringify(data)).digest("hex");
}
var SHARES_FILE = import_path.default.join(DATA_DIR, "shares.json");
var SHARE_MAX_BYTES = 1024 * 1024;
var SHARE_MAX_CHUNKS = 500;
var SHARE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
var SHARE_TTL_OPTIONS = [1, 24, 168, 720];
var SHARE_CREATE_WINDOW_MS = 60 * 60 * 1e3;
var SHARE_CREATE_MAX_PER_IP = 20;
var shareCreateAttempts = /* @__PURE__ */ new Map();
function allowShareCreation(ip) {
  const now = Date.now();
  for (const [key, value] of shareCreateAttempts) {
    if (value.resetAt <= now) shareCreateAttempts.delete(key);
  }
  const entry = shareCreateAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    shareCreateAttempts.set(ip, { count: 1, resetAt: now + SHARE_CREATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= SHARE_CREATE_MAX_PER_IP) return false;
  entry.count += 1;
  return true;
}
function readSharesDb() {
  ensureDataDir();
  if (!import_node_fs.default.existsSync(SHARES_FILE)) return { shares: [] };
  try {
    const parsed = JSON.parse(import_node_fs.default.readFileSync(SHARES_FILE, "utf8"));
    if (parsed && Array.isArray(parsed.shares) && parsed.shares.every(
      (s) => s && typeof s === "object" && typeof s.id === "string" && s.file && Array.isArray(s.file.chunks)
    )) return parsed;
    throw new Error("Forma de shares.json no v\xE1lida.");
  } catch {
    const backup = `${SHARES_FILE}.corrupt-${Date.now()}`;
    try {
      import_node_fs.default.copyFileSync(SHARES_FILE, backup);
    } catch {
    }
    console.error(`[Astra] shares.json no v\xE1lido; copia de emergencia en ${backup}`);
  }
  return { shares: [] };
}
function writeSharesDb(db) {
  ensureDataDir();
  const tmp = `${SHARES_FILE}.${process.pid}.${import_node_crypto.default.randomBytes(6).toString("hex")}.tmp`;
  import_node_fs.default.writeFileSync(tmp, JSON.stringify(db, null, 2));
  import_node_fs.default.renameSync(tmp, SHARES_FILE);
}
function hashShareToken(token) {
  return import_node_crypto.default.createHash("sha256").update(token).digest("hex");
}
function verifyShareToken(token, expectedHash) {
  if (!/^[a-f0-9]{64}$/.test(expectedHash) || !token) return false;
  const actual = Buffer.from(hashShareToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && import_node_crypto.default.timingSafeEqual(actual, expected);
}
function patchShareRecord(id, patch) {
  const db = readSharesDb();
  const share = db.shares.find((s) => s.id === id);
  if (!share) return null;
  if (patch(share)) writeSharesDb(db);
  return share;
}
function isAllowedDiscordHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
    return [
      "cdn.discordapp.com",
      "media.discordapp.net",
      "cdn.discord.com"
    ].includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}
var MAX_PROXY_DOWNLOAD_BYTES = 64 * 1024 * 1024;
function declaredBytes(response) {
  const raw = response.headers.get("content-length");
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function byteGuardTransform(label) {
  let received = 0;
  return new import_node_stream.Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      if (received > MAX_PROXY_DOWNLOAD_BYTES) {
        callback(new Error(`${label} supera el l\xEDmite de ${MAX_PROXY_DOWNLOAD_BYTES} bytes.`));
        return;
      }
      callback(null, chunk);
    }
  });
}
function shareIsActive(share) {
  return !share.revokedAt && share.expiresAt > Date.now();
}
function cleanShareChunk(raw) {
  const url = cleanAttachmentUrl(raw?.url);
  const webhookUrl = sanitizeWebhookUrl(str(raw?.webhookUrl, 500));
  const hash = str(raw?.hashSha256, 64).toLowerCase();
  if (!isAllowedDiscordHost(url) || !isValidDiscordWebhook(webhookUrl)) return null;
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  const hasExplicitRange = typeof raw?.byteStart === "number" && typeof raw?.byteEnd === "number";
  const byteStart = finiteNumber(raw?.byteStart, 550 * 1024 * 1024);
  const byteEnd = finiteNumber(raw?.byteEnd, 550 * 1024 * 1024);
  const sizeBytes = finiteNumber(raw?.sizeBytes, 550 * 1024 * 1024);
  if (sizeBytes < 0 || sizeBytes > MAX_PROXY_DOWNLOAD_BYTES) return null;
  if (hasExplicitRange && byteStart + sizeBytes !== byteEnd) return null;
  return {
    index: finiteNumber(raw?.index, SHARE_MAX_CHUNKS),
    byteStart,
    byteEnd,
    sizeBytes,
    hashSha256: hash,
    url,
    messageId: cleanMessageIds([raw?.messageId], 1)[0] || "",
    webhookUrl
  };
}
function buildShareRecord(raw) {
  const rawChunks = Array.isArray(raw?.chunks) ? raw.chunks : [];
  if (rawChunks.length === 0 || rawChunks.length > SHARE_MAX_CHUNKS) {
    throw new Error("El archivo no tiene partes compartibles.");
  }
  const chunks = [];
  const seenIndexes = /* @__PURE__ */ new Set();
  for (const rawChunk of rawChunks) {
    const chunk = cleanShareChunk(rawChunk);
    if (!chunk) {
      throw new Error("Algunas partes no son v\xE1lidas (sin hash, webhook o URL de Discord). Vuelve a subir el archivo.");
    }
    if (seenIndexes.has(chunk.index)) {
      throw new Error("El archivo tiene partes duplicadas y no se puede compartir de forma segura.");
    }
    seenIndexes.add(chunk.index);
    chunks.push(chunk);
  }
  const hasByteStart = chunks.some((c) => c.byteStart > 0);
  chunks.sort((a, b) => {
    const byPosition = hasByteStart ? a.byteStart - b.byteStart : a.index - b.index;
    return byPosition || a.index - b.index;
  });
  const size = finiteNumber(raw?.size, 550 * 1024 * 1024);
  const totalChunkBytes = chunks.reduce((total, chunk) => total + chunk.sizeBytes, 0);
  if (totalChunkBytes > 550 * 1024 * 1024) {
    throw new Error("El archivo supera el l\xEDmite de descarga del navegador (550 MB).");
  }
  const hasExplicitPositions = rawChunks.every(
    (c) => typeof c?.byteStart === "number" && typeof c?.byteEnd === "number"
  );
  if (hasExplicitPositions) {
    let expectedStart = 0;
    for (const chunk of chunks) {
      if (chunk.byteStart !== expectedStart) {
        throw new Error("Las partes del archivo tienen huecos o se solapan; no se puede compartir de forma segura.");
      }
      expectedStart = chunk.byteEnd;
    }
    if (expectedStart !== size) {
      throw new Error("El tama\xF1o del archivo no coincide con la suma de sus partes.");
    }
  } else if (size > 0 && totalChunkBytes !== size) {
    throw new Error("El tama\xF1o del archivo no coincide con la suma de sus partes.");
  }
  const hours = SHARE_TTL_OPTIONS.includes(raw?.expiresInHours) ? raw.expiresInHours : 168;
  const now = Date.now();
  const adminToken = import_node_crypto.default.randomBytes(24).toString("base64url");
  const share = {
    id: import_node_crypto.default.randomBytes(9).toString("base64url"),
    adminTokenHash: hashShareToken(adminToken),
    createdAt: now,
    expiresAt: now + hours * 60 * 60 * 1e3,
    revokedAt: null,
    downloads: 0,
    file: {
      name: str(raw?.name, 240).trim() || "archivo",
      size,
      mimeType: str(raw?.mimeType, 120) || "application/octet-stream",
      chunks
    }
  };
  return { share, adminToken };
}
function publicShareMetadata(share) {
  return {
    id: share.id,
    name: share.file.name,
    size: share.file.size,
    mimeType: share.file.mimeType,
    createdAt: share.createdAt,
    expiresAt: share.expiresAt,
    chunks: share.file.chunks.map((c) => ({
      index: c.index,
      byteStart: c.byteStart,
      byteEnd: c.byteEnd,
      sizeBytes: c.sizeBytes,
      hashSha256: c.hashSha256
    }))
  };
}
function lanAddresses() {
  const seen = /* @__PURE__ */ new Set();
  for (const addresses of Object.values(import_node_os.default.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) seen.add(address.address);
    }
  }
  return [...seen].sort();
}
function readAppEntry(account, key) {
  return account.apps?.[key] || null;
}
var upload = (0, import_multer.default)({
  storage: import_multer.default.memoryStorage(),
  limits: {
    // El cliente nunca genera partes de más de 24 MB; 32 MB deja margen sin
    // permitir que una sola petición reserve cientos de MB de RAM.
    fileSize: 32 * 1024 * 1024,
    files: 1,
    fields: 10,
    parts: 12
  }
});
function sanitizeWebhookUrl(rawUrl) {
  return (rawUrl || "").trim().replace(/^['"`\s]+|['"`\s]+$/g, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
}
var DISCORD_WEBHOOK_HOSTS = /* @__PURE__ */ new Set([
  "discord.com",
  "discordapp.com",
  "canary.discord.com",
  "ptb.discord.com"
]);
function isValidDiscordWebhook(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return false;
    if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    return /^\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{1,200}$/.test(parsed.pathname);
  } catch {
    return false;
  }
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function retryDelayMs(response, data) {
  const bodyValue = data?.retry_after;
  if (typeof bodyValue === "number" && Number.isFinite(bodyValue) && bodyValue > 0) {
    return Math.min(Math.ceil(bodyValue * 1e3) + 200, 15e3);
  }
  const headerVal = response.headers.get("retry-after");
  if (headerVal) {
    const seconds = Number(headerVal);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.ceil(seconds * 1e3) + 200, 15e3);
    }
    const dateMs = Date.parse(headerVal);
    if (Number.isFinite(dateMs)) {
      return Math.min(Math.max(0, dateMs - Date.now()) + 200, 15e3);
    }
  }
  return 1500;
}
function clientRetryAfterMs(value, fallback = 2e3) {
  const seconds = typeof value === "number" ? value : NaN;
  const ms = seconds * 1e3;
  return Number.isFinite(ms) && ms >= 0 && ms <= 24 * 60 * 60 * 1e3 ? Math.ceil(ms) : fallback;
}
var IDEMPOTENT_METHODS = /* @__PURE__ */ new Set(["GET", "HEAD", "DELETE", "OPTIONS"]);
async function fetchDiscordWithRetry(url, initFactory, maxAttempts = 4) {
  let lastResponse = null;
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const init = initFactory();
    const method = String(init.method || "GET").toUpperCase();
    const mayRetrySafely = IDEMPOTENT_METHODS.has(method);
    try {
      const res = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(2e4)
      });
      lastResponse = res;
      if (res.status === 429) {
        let body;
        try {
          body = await res.clone().json();
        } catch {
        }
        if (attempt < maxAttempts) {
          await sleep(retryDelayMs(res, body));
          continue;
        }
      }
      if (res.status >= 500 && res.status < 600 && attempt < maxAttempts && mayRetrySafely) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && mayRetrySafely) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }
      break;
    }
  }
  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error("Error de red comunicando con Discord.");
}
var APP_LABELS = {
  patomaker: "Pato Maker PRO",
  patomakernextgen: "Pato Maker Next Gen"
};
function appLabel(key) {
  return APP_LABELS[key] || key.replace(/_/g, " ");
}
function isPatoApp(key) {
  return key === "patomaker" || key === "patomakernextgen" || key.startsWith("patomaker");
}
function publicAccountFields(account, action) {
  const apps = Object.keys(account.apps || {});
  return [
    { name: "Correo", value: account.email, inline: false },
    { name: "Usuario", value: account.username, inline: true },
    { name: "C\xF3digo Disbox", value: account.syncCode, inline: true },
    { name: "ID de cuenta", value: account.accountId, inline: false },
    { name: "Creada", value: new Date(account.createdAt).toLocaleString("es-ES"), inline: true },
    { name: "\xDAltima sincron\xEDa", value: new Date(account.lastSyncedAt).toLocaleString("es-ES"), inline: true },
    { name: "Apps conectadas", value: apps.length ? apps.map(appLabel).join(", ") : "Ninguna", inline: false },
    { name: "Evento", value: action === "create" ? "Alta" : action === "delete" ? "Baja" : "Actualizaci\xF3n", inline: true }
  ];
}
async function postWebhookJson(url, payload) {
  const res = await fetchDiscordWithRetry(url, () => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  }), 2);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Discord devolvi\xF3 ${res.status}`);
  return data.id;
}
async function postWebhookFile(url, payload, fileName, contents) {
  const form = new FormData();
  form.append("payload_json", JSON.stringify(payload));
  form.append("file", new Blob([contents], { type: "application/json" }), fileName);
  const res = await fetchDiscordWithRetry(url, () => ({ method: "POST", body: form }), 2);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Discord devolvi\xF3 ${res.status}`);
  return data.id;
}
async function publishAccountCard(account, action) {
  if (!isValidDiscordWebhook(ACCOUNTS_WEBHOOK_URL)) {
    return { posted: false, reason: "not_configured" };
  }
  try {
    const titles = {
      create: "\u{1F6F0}\uFE0F Cuenta Astra creada",
      sync: "\u{1F6F0}\uFE0F Cuenta Astra actualizada",
      delete: "\u{1F5D1}\uFE0F Cuenta Astra eliminada"
    };
    const id = await postWebhookJson(ACCOUNTS_WEBHOOK_URL, {
      username: "Astra Drive \xB7 Cuentas",
      embeds: [{
        title: titles[action],
        color: action === "delete" ? 15680580 : 5793266,
        fields: publicAccountFields(account, action),
        footer: { text: `${ACCOUNTS_CHANNEL_NAME} \xB7 sin PIN ni hash` },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      }]
    });
    return { posted: true, id };
  } catch (err) {
    return { posted: false, error: err.message };
  }
}
async function publishAppSnapshot(account, key, entry) {
  if (!isPatoApp(key)) return { posted: false, reason: "not_pato_app" };
  if (!isValidDiscordWebhook(PATO_WEBHOOK_URL)) return { posted: false, reason: "not_configured" };
  try {
    const data = entry?.data || {};
    const levels = Array.isArray(data?.savedLevels) ? data.savedLevels.length : 0;
    const coins = Number(data?.walletCoins) || 0;
    const ts = new Date(entry.updatedAt || Date.now());
    const stamp = ts.toISOString().replace(/[:.]/g, "-");
    const fileName = `${key}_${account.syncCode}_${stamp}.json`;
    const id = await postWebhookFile(
      PATO_WEBHOOK_URL,
      {
        username: "Astra Drive \xB7 Pato Maker",
        embeds: [{
          title: `\u{1F3AE} Copia de ${appLabel(key)}`,
          color: 2278750,
          fields: [
            { name: "Cuenta", value: account.email, inline: false },
            { name: "C\xF3digo", value: account.syncCode, inline: true },
            { name: "Niveles guardados", value: String(levels), inline: true },
            { name: "Monedas", value: String(coins), inline: true },
            { name: "Actualizado", value: ts.toLocaleString("es-ES"), inline: true },
            { name: "Archivo adjunto", value: fileName, inline: false }
          ],
          footer: { text: PATO_CHANNEL_NAME },
          timestamp: ts.toISOString()
        }]
      },
      fileName,
      JSON.stringify({
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        app: key,
        appName: appLabel(key),
        account: {
          email: account.email,
          username: account.username,
          syncCode: account.syncCode,
          accountId: account.accountId
        },
        updatedAt: entry.updatedAt,
        data
      }, null, 2)
    );
    return { posted: true, id };
  } catch (err) {
    return { posted: false, error: err.message };
  }
}
async function publishMirror(account) {
  const accountResult = await publishAccountCard(account, "sync");
  const apps = [];
  for (const [key, entry] of Object.entries(account.apps || {})) {
    if (!isPatoApp(key)) continue;
    apps.push({ key, ...await publishAppSnapshot(account, key, entry) });
  }
  return { ok: true, account: accountResult, apps };
}
function queueMirror(label, task) {
  void task.catch((err) => console.warn(`[Astra] espejo ${label} no publicado:`, err.message));
}
function inlineScriptString(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
function renderInvalidSharePage() {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Astra Drive \xB7 Enlace no v\xE1lido</title></head>
<body><main><h1>Enlace no v\xE1lido</h1><p>Este enlace de descarga no existe o no es v\xE1lido.</p></main></body></html>`;
}
function renderShareDownloadPage(rawId) {
  const id = SHARE_ID_RE.test(rawId) ? rawId : "";
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Astra Drive \xB7 Descarga</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px;
    background: radial-gradient(circle at top, #16233a, #08090d 60%); color: #e7e9ee;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  .card { width: min(560px, 100%); background: rgba(18,20,26,.94); border: 1px solid #2b303b;
    border-radius: 20px; padding: 28px; box-shadow: 0 24px 70px rgba(0,0,0,.55); }
  .brand { color: #67e8f9; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
  h1 { font-size: 21px; margin: 14px 0 4px; word-break: break-word; }
  .sub { color: #9ca3af; font-size: 13px; margin: 0 0 22px; }
  .bar { height: 7px; border-radius: 999px; background: #262b36; overflow: hidden; margin-bottom: 12px; }
  .fill { height: 100%; width: 0; border-radius: 999px; background: linear-gradient(90deg, #06b6d4, #818cf8); transition: width .25s; }
  .status { min-height: 20px; color: #cbd5e1; font-size: 13px; margin: 0 0 18px; }
  button { width: 100%; padding: 13px 16px; border: 0; border-radius: 12px; cursor: pointer;
    background: #4f46e5; color: white; font-size: 15px; font-weight: 700; }
  button:disabled { background: #35384a; color: #8b90a0; cursor: default; }
  .error { color: #fca5a5; font-size: 13px; margin: 14px 0 0; }
  .hint { color: #6b7280; font-size: 11px; margin: 18px 0 0; text-align: center; }
  .ok { color: #6ee7b7; }
</style>
</head>
<body>
<main class="card">
  <div class="brand">\u2726 Astra Drive</div>
  <h1 id="title">Preparando descarga\u2026</h1>
  <p class="sub" id="subtitle">Compartido contigo</p>
  <div class="bar"><div class="fill" id="bar"></div></div>
  <p class="status" id="status">Consultando el enlace\u2026</p>
  <button id="download" disabled>Descargar archivo</button>
  <p class="error" id="error"></p>
  <p class="hint">El archivo se reconstruye desde Discord y se verifica antes de descargarlo.</p>
</main>
<script>
(function () {
  var id = ${inlineScriptString(id)};
  var title = document.getElementById('title');
  var subtitle = document.getElementById('subtitle');
  var status = document.getElementById('status');
  var bar = document.getElementById('bar');
  var button = document.getElementById('download');
  var errorBox = document.getElementById('error');
  var meta = null;
  var readyBlob = null;
  var FETCH_TIMEOUT_MS = 30000;
  var MAX_PART_BYTES = 64 * 1024 * 1024;
  var MAX_TOTAL_BYTES = 550 * 1024 * 1024;

  // Timeout tambi\xE9n durante la lectura del cuerpo: una parte colgada no debe
  // dejar la p\xE1gina esperando para siempre.
  function fetchWithTimeout(url) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT_MS) : null;
    var options = { cache: 'no-store' };
    if (controller) options.signal = controller.signal;
    return fetch(url, options).then(function (res) {
      return {
        response: res,
        done: function () { if (timer) { clearTimeout(timer); timer = null; } }
      };
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function humanSize(bytes) {
    if (!bytes) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return (bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + units[i];
  }
  function fail(message) {
    errorBox.textContent = message;
    status.textContent = '';
    button.disabled = true;
  }
  function saveBlob() {
    if (!readyBlob || !meta) return;
    var url = URL.createObjectURL(readyBlob);
    var link = document.createElement('a');
    link.href = url;
    link.download = meta.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  async function load() {
    var task = fetchWithTimeout('/api/shares/' + encodeURIComponent(id));
    var res = task.response;
    try {
      var data = await res.json().catch(function () { return {}; });
      if (res.status === 404 || res.status === 410) {
        fail(data.error || 'Este enlace ya no est\xE1 disponible.');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'No se pudo abrir el enlace.');
      meta = data;
      title.textContent = data.name;
      subtitle.textContent = humanSize(data.size) + ' \xB7 ' + data.chunks.length + ' partes';
      await build();
    } finally {
      task.done();
    }
  }

  async function build() {
    button.disabled = true;
    // Una Blob por parte: no conservamos todos los ArrayBuffer a la vez ni
    // hacemos una copia extra con Uint8Array antes del Blob final.
    var blobs = [];
    var total = 0;
    if (Number(meta.size) > MAX_TOTAL_BYTES) {
      throw new Error('El archivo supera el l\xEDmite de descarga del navegador (550 MB).');
    }
    // El orden lo marca la posici\xF3n de byte, igual que en el reensamblado de la app.
    var ordered = meta.chunks.slice().sort(function (a, b) {
      var ap = typeof a.byteStart === 'number' ? a.byteStart : a.index;
      var bp = typeof b.byteStart === 'number' ? b.byteStart : b.index;
      return (ap - bp) || (a.index - b.index);
    });
    for (var i = 0; i < ordered.length; i++) {
      var chunk = ordered[i];
      status.textContent = 'Descargando parte ' + (i + 1) + ' de ' + ordered.length + '\u2026';
      bar.style.width = Math.round((i / ordered.length) * 92) + '%';
      var task = fetchWithTimeout('/api/shares/' + encodeURIComponent(id) + '/chunks/' + encodeURIComponent(chunk.index));
      var res = task.response;
      var buffer = null;
      try {
        if (!res.ok) throw new Error('No se pudo descargar la parte ' + (i + 1) + ' (HTTP ' + res.status + ').');
        var declared = Number(res.headers.get('content-length'));
        if (declared > MAX_PART_BYTES) throw new Error('La parte ' + (i + 1) + ' supera el l\xEDmite seguro (64 MB).');
        buffer = await res.arrayBuffer();
        if (buffer.byteLength > MAX_PART_BYTES) throw new Error('La parte ' + (i + 1) + ' supera el l\xEDmite seguro (64 MB).');
        total += buffer.byteLength;
        if (total > MAX_TOTAL_BYTES) throw new Error('El archivo supera el l\xEDmite de descarga del navegador (550 MB).');
        if (window.crypto && window.crypto.subtle && chunk.hashSha256) {
          var digest = await crypto.subtle.digest('SHA-256', buffer);
          var hex = Array.prototype.map.call(new Uint8Array(digest), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
          if (hex !== chunk.hashSha256) throw new Error('La parte ' + (i + 1) + ' no super\xF3 la verificaci\xF3n SHA-256.');
        }
        blobs.push(new Blob([buffer], { type: 'application/octet-stream' }));
      } finally {
        task.done();
        // La Blob ya copi\xF3 los bytes: soltamos enseguida esta referencia grande.
        buffer = null;
      }
    }
    status.textContent = 'Reensamblando el archivo\u2026';
    if (meta.size && total !== meta.size) {
      throw new Error('El tama\xF1o reconstruido no coincide con el original. No se guard\xF3 el archivo.');
    }
    readyBlob = new Blob(blobs, { type: meta.mimeType || 'application/octet-stream' });
    blobs = [];
    bar.style.width = '100%';
    status.textContent = 'Listo \u2705 \xB7 pulsa \xABDescargar archivo\xBB';
    status.className = 'status ok';
    button.disabled = false;
  }

  button.addEventListener('click', saveBlob);
  load().catch(function (err) { fail(err && err.message ? err.message : 'Error inesperado al descargar.'); });
})();
</script>
</body>
</html>`;
}
async function startServer() {
  const app = (0, import_express.default)();
  app.use((req, res, next) => {
    const origin = String(req.header("origin") || "");
    res.setHeader("Vary", "Origin");
    if (origin && isAllowedLocalOrigin(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Astra-Token");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use((req, res, next) => {
    if (!isLoopbackRequest(req) && isLanBlockedEndpoint(req)) {
      res.status(403).json({
        ok: false,
        error: "Este endpoint solo est\xE1 disponible desde este equipo (loopback)."
      });
      return;
    }
    next();
  });
  app.use(import_express.default.json({ limit: "5mb" }));
  app.get("/api/discord/ping", async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.query.url || ""));
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ ok: false, error: "URL de Webhook inv\xE1lida." });
        return;
      }
      const start = performance.now();
      const response = await fetchDiscordWithRetry(
        cleanUrl,
        () => ({
          method: "GET",
          headers: { Accept: "application/json" }
        }),
        1
      );
      const latencyMs = Math.round(performance.now() - start);
      const remainingHeader = response.headers.get("x-ratelimit-remaining");
      const limitHeader = response.headers.get("x-ratelimit-limit");
      const resetAfterHeader = response.headers.get("x-ratelimit-reset-after");
      const rateLimitRemaining = remainingHeader !== null ? Number(remainingHeader) : void 0;
      const rateLimitLimit = limitHeader !== null ? Number(limitHeader) : void 0;
      const rateLimitResetAfterSec = resetAfterHeader !== null ? Number(resetAfterHeader) : void 0;
      if (response.status === 429) {
        const errBody = await response.json().catch(() => ({}));
        const retryAfterMs = clientRetryAfterMs(errBody.retry_after);
        res.status(429).json({
          ok: false,
          rateLimited: true,
          retryAfterMs,
          latencyMs,
          rateLimitRemaining: 0,
          rateLimitLimit,
          rateLimitResetAfterSec,
          error: errBody.message || `L\xEDmite de velocidad Discord (HTTP 429). Espera ${Math.ceil(retryAfterMs / 1e3)}s.`
        });
        return;
      }
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        res.status(response.status).json({
          ok: false,
          latencyMs,
          rateLimitRemaining,
          rateLimitLimit,
          rateLimitResetAfterSec,
          error: errBody.message || `Discord respondi\xF3 HTTP ${response.status}`
        });
        return;
      }
      const data = await response.json();
      res.json({
        ok: true,
        latencyMs,
        name: data.name,
        channel_id: data.channel_id,
        guild_id: data.guild_id,
        rateLimited: false,
        rateLimitRemaining: Number.isFinite(rateLimitRemaining) ? rateLimitRemaining : void 0,
        rateLimitLimit: Number.isFinite(rateLimitLimit) ? rateLimitLimit : void 0,
        rateLimitResetAfterSec: Number.isFinite(rateLimitResetAfterSec) ? rateLimitResetAfterSec : void 0
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Error interno al verificar Webhook."
      });
    }
  });
  app.post("/api/discord/webhook", upload.single("file"), async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.body?.webhookUrl || ""));
      const content = String(req.body?.content || "").slice(0, 2e3);
      const file = req.file;
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ error: "URL de Webhook inv\xE1lida." });
        return;
      }
      if (!file) {
        res.status(400).json({ error: "No se recibi\xF3 ninguna partici\xF3n binaria." });
        return;
      }
      const response = await fetchDiscordWithRetry(`${cleanUrl}?wait=true`, () => {
        const formData = new FormData();
        const blob = new Blob([new Uint8Array(file.buffer)], {
          type: file.mimetype || "application/octet-stream"
        });
        formData.append("files[0]", blob, file.originalname || "chunk.bin");
        formData.append("content", content || `Disbox Chunk | ${file.originalname}`);
        return {
          method: "POST",
          body: formData
        };
      });
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text.slice(0, 500) };
      }
      if (response.status === 413) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        res.status(413).json({
          error: `La partici\xF3n (${sizeMb} MB) supera el l\xEDmite permitido por Discord (10 MB en servidores sin Boost). Reduce el tama\xF1o de partici\xF3n a 8 MB o 4 MB.`,
          code: "DISCORD_PAYLOAD_TOO_LARGE",
          ...data
        });
        return;
      }
      if (!response.ok && !data.error && !data.message) {
        res.status(response.status).json({
          error: `Discord rechaz\xF3 el env\xEDo (HTTP ${response.status}).`,
          ...data
        });
        return;
      }
      res.status(response.status).json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Error subiendo partici\xF3n a Discord."
      });
    }
  });
  app.get("/api/discord/message", async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.query.webhookUrl || ""));
      const messageId = String(req.query.messageId || "").trim();
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ error: "webhookUrl inv\xE1lido." });
        return;
      }
      if (!messageId) {
        res.status(400).json({ error: "messageId es requerido." });
        return;
      }
      const response = await fetchDiscordWithRetry(`${cleanUrl}/messages/${encodeURIComponent(messageId)}`, () => ({
        method: "GET",
        headers: { Accept: "application/json" }
      }));
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Error leyendo mensaje de Discord."
      });
    }
  });
  app.post("/api/discord/message", async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.body?.webhookUrl || ""));
      const content = String(req.body?.content || "").slice(0, 2e3);
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ error: "webhookUrl inv\xE1lido." });
        return;
      }
      if (!content) {
        res.status(400).json({ error: "content es requerido." });
        return;
      }
      const response = await fetchDiscordWithRetry(`${cleanUrl}?wait=true`, () => ({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
      }));
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Error publicando mensaje en Discord."
      });
    }
  });
  app.patch("/api/discord/message", async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.body?.webhookUrl || ""));
      const messageId = String(req.body?.messageId || "").trim();
      const content = String(req.body?.content || "").slice(0, 2e3);
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ error: "webhookUrl inv\xE1lido." });
        return;
      }
      if (!messageId) {
        res.status(400).json({ error: "messageId es requerido." });
        return;
      }
      if (!content) {
        res.status(400).json({ error: "content es requerido." });
        return;
      }
      const response = await fetchDiscordWithRetry(`${cleanUrl}/messages/${encodeURIComponent(messageId)}`, () => ({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
      }));
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Error actualizando mensaje en Discord."
      });
    }
  });
  app.delete("/api/discord/message", async (req, res) => {
    try {
      const cleanUrl = sanitizeWebhookUrl(String(req.body?.webhookUrl || ""));
      const messageId = String(req.body?.messageId || "").trim();
      if (!isValidDiscordWebhook(cleanUrl)) {
        res.status(400).json({ error: "webhookUrl inv\xE1lido." });
        return;
      }
      if (!messageId) {
        res.status(400).json({ error: "messageId es requerido." });
        return;
      }
      const response = await fetchDiscordWithRetry(`${cleanUrl}/messages/${encodeURIComponent(messageId)}`, () => ({
        method: "DELETE"
      }));
      if (response.status === 204 || response.ok) {
        res.json({ ok: true });
        return;
      }
      if (response.status === 404) {
        res.json({ ok: true, alreadyDeleted: true });
        return;
      }
      const data = await response.json().catch(() => ({}));
      res.status(response.status).json({ ok: false, ...data });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Error eliminando mensaje en Discord."
      });
    }
  });
  app.get("/api/discord/download", async (req, res) => {
    try {
      let cdnUrl = String(req.query.url || "").trim();
      const webhookUrl = sanitizeWebhookUrl(String(req.query.webhookUrl || ""));
      const messageId = String(req.query.messageId || "").trim();
      if (!isAllowedDiscordHost(cdnUrl)) {
        res.status(400).send("Solo se permiten URLs de Discord CDN.");
        return;
      }
      let response = await fetchDiscordWithRetry(cdnUrl, () => ({ method: "GET" }), 3);
      let refreshedUrl = null;
      if (!response.ok && [401, 403, 404, 410].includes(response.status) && isValidDiscordWebhook(webhookUrl) && messageId) {
        const msgRes = await fetchDiscordWithRetry(
          `${webhookUrl}/messages/${encodeURIComponent(messageId)}`,
          () => ({ method: "GET", headers: { Accept: "application/json" } }),
          3
        );
        if (msgRes.ok) {
          const msgData = await msgRes.json();
          const freshUrl = msgData.attachments?.[0]?.url;
          if (freshUrl && isAllowedDiscordHost(freshUrl)) {
            refreshedUrl = freshUrl;
            cdnUrl = freshUrl;
            response = await fetchDiscordWithRetry(freshUrl, () => ({ method: "GET" }), 3);
          }
        }
      }
      if (!response.ok) {
        res.status(response.status).send(`Error al descargar desde Discord (HTTP ${response.status}).`);
        return;
      }
      if (declaredBytes(response) > MAX_PROXY_DOWNLOAD_BYTES) {
        res.status(413).send("La descarga supera el l\xEDmite seguro del proxy (64 MB).");
        return;
      }
      if (!response.body) {
        res.status(502).send("Discord no devolvi\xF3 cuerpo para esta descarga.");
        return;
      }
      const contentType = response.headers.get("content-type") || "application/octet-stream";
      const contentLength = response.headers.get("content-length");
      res.setHeader("Content-Type", contentType);
      if (contentLength) res.setHeader("Content-Length", contentLength);
      if (refreshedUrl) res.setHeader("X-Refreshed-Attachment-Url", refreshedUrl);
      res.setHeader("Access-Control-Expose-Headers", "X-Refreshed-Attachment-Url");
      (0, import_node_stream.pipeline)(
        import_node_stream.Readable.fromWeb(response.body),
        byteGuardTransform("La descarga"),
        res,
        (err) => {
          if (!err) return;
          if (!res.headersSent) {
            res.status(502).send("No se pudo transferir la descarga desde Discord.");
          } else {
            res.destroy();
          }
        }
      );
    } catch (err) {
      res.status(500).send(err instanceof Error ? err.message : "Error descargando partici\xF3n.");
    }
  });
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").send("User-agent: *\nDisallow: /\n");
  });
  app.get("/api/shares/config", (_req, res) => {
    const configured = String(process.env.ASTRA_PUBLIC_BASE_URL || "").trim().replace(/^['"`\s]+|['"`\s]+$/g, "").replace(/\/+$/, "");
    res.json({
      port: PORT,
      localBase: `http://localhost:${PORT}`,
      lanBases: lanAddresses().map((ip) => `http://${ip}:${PORT}`),
      publicBaseUrl: /^https?:\/\//i.test(configured) ? configured : null,
      expiresInHours: 168
    });
  });
  app.post("/api/shares", (req, res) => {
    try {
      if (Buffer.byteLength(JSON.stringify(req.body ?? {}), "utf8") > SHARE_MAX_BYTES) {
        res.status(413).json({ ok: false, error: "El manifiesto es demasiado grande." });
        return;
      }
      const clientIp = String(req.ip || req.socket.remoteAddress || "unknown");
      const db = readSharesDb();
      db.shares = db.shares.filter((s) => s.revokedAt === null && s.expiresAt > Date.now() - 864e5);
      const activeCount = db.shares.filter(shareIsActive).length;
      if (activeCount >= 100) {
        res.status(429).json({ ok: false, error: "Hay demasiados enlaces activos. Revoca alguno antes de crear otro." });
        return;
      }
      if (!allowShareCreation(clientIp)) {
        res.status(429).json({ ok: false, error: "Demasiados enlaces creados desde esta IP. Int\xE9ntalo m\xE1s tarde." });
        return;
      }
      const { share, adminToken } = buildShareRecord(req.body);
      db.shares.push(share);
      writeSharesDb(db);
      res.status(201).json({
        ok: true,
        id: share.id,
        adminToken,
        path: `/s/${share.id}`,
        expiresAt: share.expiresAt,
        chunks: share.file.chunks.length
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : "No se pudo crear el enlace." });
    }
  });
  app.get("/api/shares/:id/chunks/:index", async (req, res) => {
    try {
      const id = String(req.params.id || "");
      if (!SHARE_ID_RE.test(id)) {
        res.status(404).send("Enlace no v\xE1lido.");
        return;
      }
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0) {
        res.status(400).send("\xCDndice de parte no v\xE1lido.");
        return;
      }
      const share = readSharesDb().shares.find((s) => s.id === id);
      if (!share || !shareIsActive(share)) {
        res.status(410).send("Este enlace ha caducado o fue revocado.");
        return;
      }
      const chunk = share.file.chunks.find((c) => c.index === index);
      if (!chunk) {
        res.status(404).send("Parte no encontrada.");
        return;
      }
      let response = await fetchDiscordWithRetry(chunk.url, () => ({ method: "GET" }), 3);
      let renewedUrl = null;
      if (!response.ok && [401, 403, 404, 410].includes(response.status) && chunk.messageId && isValidDiscordWebhook(chunk.webhookUrl)) {
        const msgRes = await fetchDiscordWithRetry(
          `${chunk.webhookUrl}/messages/${encodeURIComponent(chunk.messageId)}`,
          () => ({ method: "GET", headers: { Accept: "application/json" } }),
          3
        );
        if (msgRes.ok) {
          const msgData = await msgRes.json().catch(() => ({}));
          const freshUrl = msgData.attachments?.[0]?.url;
          if (freshUrl && isAllowedDiscordHost(freshUrl)) {
            renewedUrl = freshUrl;
            response = await fetchDiscordWithRetry(freshUrl, () => ({ method: "GET" }), 3);
          }
        }
      }
      let current = share;
      if (renewedUrl) {
        const renewed = renewedUrl;
        current = patchShareRecord(id, (s) => {
          if (!shareIsActive(s)) return false;
          const target = s.file.chunks.find((c) => c.index === index);
          if (!target) return false;
          target.url = renewed;
          return true;
        }) || current;
      } else {
        current = readSharesDb().shares.find((s) => s.id === id) || current;
      }
      if (!shareIsActive(current)) {
        res.status(410).send("Este enlace ha caducado o fue revocado.");
        return;
      }
      if (!response.ok) {
        res.status(response.status).send(`Discord devolvi\xF3 HTTP ${response.status} al servir esta parte.`);
        return;
      }
      if (declaredBytes(response) > MAX_PROXY_DOWNLOAD_BYTES) {
        res.status(413).send("La parte supera el l\xEDmite seguro del proxy (64 MB).");
        return;
      }
      if (!response.body) {
        res.status(502).send("Discord no devolvi\xF3 cuerpo para esta parte.");
        return;
      }
      const pieces = [];
      let total = 0;
      for await (const piece of import_node_stream.Readable.fromWeb(response.body)) {
        if (res.destroyed) return;
        const buffer = Buffer.isBuffer(piece) ? piece : Buffer.from(piece);
        total += buffer.length;
        if (total > MAX_PROXY_DOWNLOAD_BYTES) {
          const err = new Error("La parte supera el l\xEDmite seguro del proxy (64 MB).");
          err.status = 413;
          throw err;
        }
        pieces.push(buffer);
      }
      const body = Buffer.concat(pieces, total);
      const actual = import_node_crypto.default.createHash("sha256").update(body).digest("hex");
      if (actual !== chunk.hashSha256) {
        res.status(502).send("La parte descargada no coincide con su hash SHA-256.");
        return;
      }
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Length", String(body.length));
      res.setHeader("Cache-Control", "no-store");
      res.send(body);
    } catch (err) {
      res.status(errorStatus(err)).send(err instanceof Error ? err.message : "Error sirviendo la parte.");
    }
  });
  app.get("/api/shares/:id/peek", (req, res) => {
    const id = String(req.params.id || "");
    if (!SHARE_ID_RE.test(id)) {
      res.status(404).json({ ok: false, error: "Enlace no v\xE1lido." });
      return;
    }
    const share = readSharesDb().shares.find((s) => s.id === id);
    if (!share) {
      res.status(404).json({ ok: false, error: "Enlace no encontrado." });
      return;
    }
    if (!shareIsActive(share)) {
      res.status(410).json({ ok: false, error: share.revokedAt ? "Este enlace fue revocado." : "Este enlace ha caducado." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(publicShareMetadata(share));
  });
  app.get("/api/shares/:id", (req, res) => {
    const id = String(req.params.id || "");
    if (!SHARE_ID_RE.test(id)) {
      res.status(404).json({ ok: false, error: "Enlace no v\xE1lido." });
      return;
    }
    const share = patchShareRecord(id, (s) => {
      if (!shareIsActive(s)) return false;
      s.downloads += 1;
      return true;
    });
    if (!share) {
      res.status(404).json({ ok: false, error: "Enlace no encontrado." });
      return;
    }
    if (!shareIsActive(share)) {
      res.status(410).json({ ok: false, error: share.revokedAt ? "Este enlace fue revocado." : "Este enlace ha caducado." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(publicShareMetadata(share));
  });
  app.delete("/api/shares/:id", (req, res) => {
    const id = String(req.params.id || "");
    if (!SHARE_ID_RE.test(id)) {
      res.status(404).json({ ok: false, error: "Enlace no v\xE1lido." });
      return;
    }
    const token = getAuthToken(req);
    const share = readSharesDb().shares.find((s) => s.id === id);
    if (!share || !verifyShareToken(token, share.adminTokenHash)) {
      res.status(403).json({ ok: false, error: "No tienes permiso para revocar este enlace." });
      return;
    }
    const updated = patchShareRecord(id, (s) => {
      if (s.revokedAt) return false;
      s.revokedAt = Date.now();
      return true;
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: "Enlace no encontrado." });
      return;
    }
    res.json({ ok: true });
  });
  app.get("/s/:id", (req, res) => {
    const id = String(req.params.id || "");
    if (!SHARE_ID_RE.test(id)) {
      res.status(404).type("html").send(renderInvalidSharePage());
      return;
    }
    const share = readSharesDb().shares.find((s) => s.id === id);
    if (!share) {
      res.status(404).type("html").send(renderInvalidSharePage());
      return;
    }
    if (!shareIsActive(share)) {
      res.status(410).type("html").send(renderShareDownloadPage(id));
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(renderShareDownloadPage(id));
  });
  app.post("/api/astradrive/register", (req, res) => {
    try {
      const email = str(req.body?.email, 200).trim().toLowerCase();
      const username = str(req.body?.username, 80).trim();
      const pin = str(req.body?.pin, 100).trim();
      if (!isValidEmail(email)) {
        res.status(400).json({ ok: false, message: "Introduce un correo v\xE1lido." });
        return;
      }
      if (username.length < 2) {
        res.status(400).json({ ok: false, message: "El nombre debe tener al menos 2 caracteres." });
        return;
      }
      if (pin.length < 4) {
        res.status(400).json({ ok: false, message: "El PIN debe tener al menos 4 caracteres." });
        return;
      }
      const clientIp = String(req.ip || req.socket.remoteAddress || "unknown");
      if (!allowRegisterAttempt(clientIp)) {
        res.status(429).json({ ok: false, message: "Demasiados registros desde esta IP. Int\xE9ntalo m\xE1s tarde." });
        return;
      }
      const isAdminEmail = Boolean(ADMIN_EMAIL && email === ADMIN_EMAIL);
      const adminSecretOk = ADMIN_SETUP_KEY ? safeSecretEqual(str(req.body?.adminSetupKey, 200), ADMIN_SETUP_KEY) : isLoopbackRequest(req);
      if (isAdminEmail && !adminSecretOk) {
        res.status(403).json({
          ok: false,
          message: "Ese correo requiere la clave de configuraci\xF3n de administrador (ASTRA_ADMIN_SETUP_KEY)."
        });
        return;
      }
      const db = readAccountsDb();
      if (db.accounts.some((a) => a.email === email)) {
        res.status(409).json({ ok: false, message: "Ya existe una cuenta Astra con ese correo. Inicia sesi\xF3n." });
        return;
      }
      const { salt, hash } = hashPin(pin);
      const token = import_node_crypto.default.randomBytes(32).toString("hex");
      const now = Date.now();
      const cloudSave = sanitizeCloudSave(req.body?.cloudSave);
      cloudSave.syncedAt = now;
      const account = {
        accountId: import_node_crypto.default.randomUUID(),
        email,
        username,
        syncCode: generateSyncCode(db.accounts),
        pinSalt: salt,
        pinHash: hash,
        sessions: [token],
        createdAt: now,
        lastSyncedAt: now,
        cloudSave,
        isAdmin: isAdminEmail && adminSecretOk,
        adminGrantedBy: isAdminEmail && adminSecretOk ? ADMIN_SETUP_KEY ? "setup-key" : "local" : void 0
      };
      db.accounts.push(account);
      writeAccountsDb(db);
      console.log(`[Astra] Cuenta creada: ${account.syncCode} (${email})`);
      queueMirror("alta de cuenta", publishAccountCard(account, "create"));
      res.status(201).json({
        ok: true,
        session: publicSession(account, token),
        cloudSave,
        message: `Cuenta Astra creada (${account.syncCode}). Tu unidad ya se guarda en el servidor.`
      });
    } catch (err) {
      console.error("[Astra] register error", err);
      res.status(errorStatus(err)).json({ ok: false, message: err?.message || "No se pudo crear la cuenta." });
    }
  });
  app.post("/api/astradrive/login", (req, res) => {
    try {
      const identifier = str(req.body?.identifier, 200).trim().toLowerCase();
      const pin = str(req.body?.pin, 100).trim();
      if (!identifier || !pin) {
        res.status(400).json({ ok: false, message: "Introduce correo o c\xF3digo y PIN." });
        return;
      }
      const clientIp = String(req.ip || req.socket.remoteAddress || "unknown");
      if (!allowLoginAttempt(clientIp)) {
        res.status(429).json({ ok: false, message: "Demasiados intentos de acceso desde esta IP. Int\xE9ntalo m\xE1s tarde." });
        return;
      }
      const db = readAccountsDb();
      const account = db.accounts.find((a) => a.email === identifier || a.syncCode.toLowerCase() === identifier);
      if (account?.blockedUntil && account.blockedUntil > Date.now()) {
        const minutes = Math.ceil((account.blockedUntil - Date.now()) / 6e4);
        res.status(403).json({ ok: false, message: `Cuenta bloqueada temporalmente. Int\xE9ntalo en ${minutes} min.` });
        return;
      }
      if (account?.blockedUntil && account.blockedUntil <= Date.now()) {
        account.blockedUntil = void 0;
        account.failedLoginAttempts = 0;
      }
      if (!account || !verifyPin(pin, account.pinSalt, account.pinHash)) {
        if (account) {
          account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
          if (account.failedLoginAttempts >= 5) {
            account.blockedUntil = Date.now() + 15 * 60 * 1e3;
            account.failedLoginAttempts = 0;
            writeAccountsDb(db);
            res.status(403).json({ ok: false, message: "Cuenta bloqueada 15 minutos por demasiados PIN incorrectos." });
            return;
          }
          writeAccountsDb(db);
        }
        res.status(401).json({ ok: false, message: "Correo/c\xF3digo o PIN incorrectos." });
        return;
      }
      if (!ADMIN_SETUP_KEY && account.isAdmin === true && !account.adminGrantedBy && ADMIN_EMAIL && account.email === ADMIN_EMAIL) {
        account.adminGrantedBy = "local";
      }
      const token = import_node_crypto.default.randomBytes(32).toString("hex");
      account.sessions = [...account.sessions.slice(-9), token];
      account.failedLoginAttempts = 0;
      account.blockedUntil = void 0;
      const rawIncoming = req.body?.cloudSave;
      const incomingRevision = cloudSaveRevision(rawIncoming);
      const remoteRevision = cloudSaveRevision(account.cloudSave);
      let cloudSave = account.cloudSave;
      let appliedLocalSave = false;
      let conflict = false;
      if (hasCloudSaveRevision(rawIncoming) && incomingRevision > remoteRevision) {
        cloudSave = sanitizeCloudSave(rawIncoming);
        cloudSave.syncedAt = Date.now();
        account.cloudSave = cloudSave;
        account.lastSyncedAt = cloudSave.syncedAt;
        appliedLocalSave = true;
      } else if (hasCloudSaveRevision(rawIncoming) && incomingRevision < remoteRevision) {
        conflict = true;
      }
      writeAccountsDb(db);
      res.json({
        ok: true,
        session: publicSession(account, token),
        cloudSave,
        appliedLocalSave,
        conflict,
        localUpdatedAt: incomingRevision,
        remoteUpdatedAt: remoteRevision,
        message: conflict ? `Sesi\xF3n iniciada como ${account.username}. La copia de la cuenta es m\xE1s reciente; se conserv\xF3 esa versi\xF3n.` : appliedLocalSave ? `Sesi\xF3n iniciada como ${account.username}. Se subi\xF3 tu copia local m\xE1s reciente.` : `Sesi\xF3n iniciada como ${account.username}.`
      });
    } catch (err) {
      console.error("[Astra] login error", err);
      res.status(errorStatus(err)).json({ ok: false, message: err?.message || "No se pudo iniciar sesi\xF3n." });
    }
  });
  app.get("/api/astradrive/load", (req, res) => {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!account || !token) {
      res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
      return;
    }
    res.json({ ok: true, session: publicSession(account, token), cloudSave: account.cloudSave });
  });
  app.post("/api/astradrive/sync", (req, res) => {
    try {
      const token = getAuthToken(req);
      const db = readAccountsDb();
      const account = token && db.accounts.find((a) => a.sessions.includes(token));
      if (!account || !token) {
        res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
        return;
      }
      const rawIncoming = req.body?.cloudSave;
      const incoming = sanitizeCloudSave(rawIncoming);
      if (saveSignature(incoming) === saveSignature(account.cloudSave)) {
        res.json({ ok: true, unchanged: true, session: publicSession(account, token), cloudSave: account.cloudSave });
        return;
      }
      const clientHasRevision = hasCloudSaveRevision(rawIncoming);
      const incomingRevision = cloudSaveRevision(rawIncoming);
      const remoteRevision = cloudSaveRevision(account.cloudSave);
      if (clientHasRevision && incomingRevision <= remoteRevision) {
        res.json({
          ok: true,
          unchanged: false,
          conflict: true,
          session: publicSession(account, token),
          cloudSave: account.cloudSave,
          localUpdatedAt: incomingRevision,
          remoteUpdatedAt: remoteRevision,
          message: "La copia guardada es m\xE1s reciente; no se sobrescribi\xF3."
        });
        return;
      }
      incoming.syncedAt = Date.now();
      account.cloudSave = incoming;
      account.lastSyncedAt = incoming.syncedAt;
      writeAccountsDb(db);
      res.json({
        ok: true,
        unchanged: false,
        conflict: false,
        session: publicSession(account, token),
        cloudSave: account.cloudSave
      });
    } catch (err) {
      console.error("[Astra] sync error", err);
      res.status(errorStatus(err)).json({ ok: false, message: err?.message || "No se pudo sincronizar la cuenta." });
    }
  });
  app.get("/api/astradrive/apps", (req, res) => {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!account || !token) {
      res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
      return;
    }
    const apps = Object.entries(account.apps || {}).map(([key, entry]) => ({
      key,
      updatedAt: entry?.updatedAt || 0,
      signature: entry?.signature || null
    }));
    res.json({ ok: true, apps });
  });
  app.get("/api/astradrive/apps/:key", (req, res) => {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!account || !token) {
      res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
      return;
    }
    const key = normalizeAppKey(req.params.key);
    if (!key) {
      res.status(400).json({ ok: false, message: "Clave de app inv\xE1lida." });
      return;
    }
    const entry = readAppEntry(account, key);
    res.json({ ok: true, key, data: entry?.data ?? null, updatedAt: entry?.updatedAt || 0, signature: entry?.signature || null });
  });
  app.put("/api/astradrive/apps/:key", (req, res) => {
    try {
      const token = getAuthToken(req);
      const db = readAccountsDb();
      const account = token && db.accounts.find((a) => a.sessions.includes(token));
      if (!account || !token) {
        res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
        return;
      }
      const key = normalizeAppKey(req.params.key);
      if (!key) {
        res.status(400).json({ ok: false, message: "Clave de app inv\xE1lida." });
        return;
      }
      const raw = JSON.stringify(req.body?.data ?? null);
      if (Buffer.byteLength(raw, "utf8") > APP_DATA_MAX_BYTES) {
        res.status(413).json({ ok: false, message: "El datos de la app supera el l\xEDmite de 2 MB." });
        return;
      }
      const existingKeys = Object.keys(account.apps || {});
      if (!existingKeys.includes(key) && existingKeys.length >= APP_DATA_MAX_PER_ACCOUNT) {
        res.status(413).json({ ok: false, message: "Esta cuenta alcanz\xF3 el l\xEDmite de apps conectadas." });
        return;
      }
      const data = JSON.parse(raw);
      const signature = appSignature(data);
      const previous = readAppEntry(account, key);
      if (previous?.signature === signature) {
        res.json({ ok: true, unchanged: true, key, updatedAt: previous.updatedAt || 0, signature });
        return;
      }
      const updatedAt = Date.now();
      account.apps = { ...account.apps || {}, [key]: { data, updatedAt, signature } };
      account.lastSyncedAt = updatedAt;
      writeAccountsDb(db);
      if (isPatoApp(key)) {
        queueMirror(`datos de ${key}`, publishAppSnapshot(account, key, { data, updatedAt, signature }));
      }
      res.json({ ok: true, unchanged: false, key, updatedAt, signature, session: publicSession(account, token) });
    } catch (err) {
      console.error("[Astra] app data error", err);
      res.status(errorStatus(err)).json({
        ok: false,
        message: err?.message || "No se pudo sincronizar los datos de la app."
      });
    }
  });
  app.get("/api/astradrive/sync/status", (req, res) => {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!account || !token) {
      res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
      return;
    }
    const apps = Object.entries(account.apps || {}).map(([key, entry]) => ({
      key,
      updatedAt: entry?.updatedAt || 0
    })).sort((a, b) => a.key.localeCompare(b.key));
    res.json({
      ok: true,
      account: {
        email: account.email,
        syncCode: account.syncCode,
        createdAt: account.createdAt,
        lastSyncedAt: account.lastSyncedAt
      },
      astra: {
        lastSyncedAt: account.cloudSave?.syncedAt || 0,
        servers: Array.isArray(account.cloudSave?.servers) ? account.cloudSave.servers.length : 0,
        channels: Array.isArray(account.cloudSave?.servers) ? account.cloudSave.servers.reduce((n, s) => n + (Array.isArray(s?.channels) ? s.channels.length : 0), 0) : 0
      },
      apps,
      discord: {
        botConfigured: Boolean(BOT_TOKEN),
        adminConfigured: Boolean(ADMIN_EMAIL)
      }
    });
  });
  app.get("/api/astradrive/mirror/status", (req, res) => {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!account || !token) {
      res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
      return;
    }
    res.json({
      ok: true,
      channels: {
        accounts: { name: ACCOUNTS_CHANNEL_NAME, configured: isValidDiscordWebhook(ACCOUNTS_WEBHOOK_URL) },
        pato: { name: PATO_CHANNEL_NAME, configured: isValidDiscordWebhook(PATO_WEBHOOK_URL) }
      },
      appCount: Object.keys(account.apps || {}).filter(isPatoApp).length
    });
  });
  app.post("/api/astradrive/mirror/publish", async (req, res) => {
    try {
      const token = getAuthToken(req);
      const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
      if (!account || !token) {
        res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
        return;
      }
      if (!allowMirrorPublish(account.accountId)) {
        res.status(429).json({ ok: false, message: "Demasiadas publicaciones del espejo. Int\xE9ntalo m\xE1s tarde." });
        return;
      }
      res.json(await publishMirror(account));
    } catch (err) {
      console.error("[Astra] mirror publish error", err);
      res.status(500).json({ ok: false, message: "No se pudo publicar el espejo en Discord." });
    }
  });
  app.get("/api/astradrive/webhook", requireAstraAdmin, (_req, res) => {
    const url = ACCOUNTS_WEBHOOK_URL;
    if (!isValidDiscordWebhook(url)) {
      res.status(404).json({ ok: false, message: "No hay webhook configurado en Astra." });
      return;
    }
    res.json({ ok: true, url });
  });
  app.post("/api/astradrive/logout", (req, res) => {
    try {
      const token = getAuthToken(req);
      const db = readAccountsDb();
      const account = token && db.accounts.find((a) => a.sessions.includes(token));
      if (account && token) {
        account.sessions = account.sessions.filter((s) => s !== token);
        writeAccountsDb(db);
      }
      res.json({ ok: true });
    } catch (err) {
      console.error("[Astra] logout error", err);
      res.status(errorStatus(err)).json({ ok: false, message: err?.message || "No se pudo cerrar la sesi\xF3n." });
    }
  });
  app.delete("/api/astradrive/account", (req, res) => {
    try {
      const token = getAuthToken(req);
      const pin = str(req.body?.pin, 100).trim();
      const db = readAccountsDb();
      const account = token && db.accounts.find((a) => a.sessions.includes(token));
      if (!account || !token) {
        res.status(401).json({ ok: false, message: "Sesi\xF3n no autorizada." });
        return;
      }
      if (!verifyPin(pin, account.pinSalt, account.pinHash)) {
        res.status(403).json({ ok: false, message: "PIN incorrecto." });
        return;
      }
      db.accounts = db.accounts.filter((a) => a.accountId !== account.accountId);
      writeAccountsDb(db);
      queueMirror("baja de cuenta", publishAccountCard(account, "delete"));
      res.json({ ok: true, message: "Cuenta eliminada del servidor." });
    } catch (err) {
      console.error("[Astra] account delete error", err);
      res.status(errorStatus(err)).json({ ok: false, message: err?.message || "No se pudo eliminar la cuenta." });
    }
  });
  function requireAstraAdmin(req, res, next) {
    const token = getAuthToken(req);
    const account = token && readAccountsDb().accounts.find((a) => a.sessions.includes(token));
    if (!ADMIN_EMAIL || !account || !token || !hasAdminPrivileges(account)) {
      res.status(403).json({
        ok: false,
        message: "Solo la cuenta administradora de Astra (registrada con ASTRA_ADMIN_SETUP_KEY) puede gestionar Discord."
      });
      return;
    }
    next();
  }
  async function discordBot(endpoint, init = {}) {
    return fetchDiscordWithRetry(
      "https://discord.com/api/v10" + endpoint,
      () => ({
        ...init,
        headers: {
          Authorization: `Bot ${BOT_TOKEN}`,
          "Content-Type": "application/json",
          ...init.headers || {}
        }
      }),
      2
    );
  }
  app.get("/api/discord/bot/status", (_req, res) => {
    res.json({ configured: Boolean(BOT_TOKEN), adminConfigured: Boolean(ADMIN_EMAIL) });
  });
  app.get("/api/discord/bot/me", requireAstraAdmin, async (_req, res) => {
    if (!BOT_TOKEN) {
      res.status(400).json({ ok: false, message: "DISCORD_BOT_TOKEN no configurado." });
      return;
    }
    try {
      const response = await discordBot("/users/@me");
      const data = await response.json();
      res.status(response.status).json({ ok: response.ok, username: data.username, id: data.id });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : "Error con Discord." });
    }
  });
  app.get("/api/discord/bot/guilds", requireAstraAdmin, async (_req, res) => {
    if (!BOT_TOKEN) {
      res.status(400).json({ ok: false, message: "DISCORD_BOT_TOKEN no configurado." });
      return;
    }
    try {
      const response = await discordBot("/users/@me/guilds?limit=200");
      const data = await response.json();
      res.status(response.status).json({
        ok: response.ok,
        guilds: Array.isArray(data) ? data.map((g) => ({ id: g.id, name: g.name, owner: g.owner, permissions: g.permissions })) : []
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : "Error con Discord." });
    }
  });
  app.get("/api/discord/bot/channels", requireAstraAdmin, async (req, res) => {
    if (!BOT_TOKEN) {
      res.status(400).json({ ok: false, message: "DISCORD_BOT_TOKEN no configurado." });
      return;
    }
    const guildId = str(req.query.guildId, 30).replace(/[^0-9]/g, "");
    if (!guildId) {
      res.status(400).json({ ok: false, message: "Falta guildId." });
      return;
    }
    try {
      const response = await discordBot(`/guilds/${guildId}/channels`);
      const data = await response.json();
      res.status(response.status).json({
        ok: response.ok,
        channels: Array.isArray(data) ? data.filter((c) => c.type === 0 || c.type === 5).map((c) => ({ id: c.id, name: c.name, type: c.type })) : []
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : "Error con Discord." });
    }
  });
  app.post("/api/discord/bot/webhooks", requireAstraAdmin, async (req, res) => {
    if (!BOT_TOKEN) {
      res.status(400).json({ ok: false, message: "DISCORD_BOT_TOKEN no configurado." });
      return;
    }
    const channelId = str(req.body?.channelId, 30).replace(/[^0-9]/g, "");
    const name = str(req.body?.name, 80).trim() || "Astra Drive";
    if (!channelId) {
      res.status(400).json({ ok: false, message: "Falta channelId." });
      return;
    }
    try {
      const response = await discordBot(`/channels/${channelId}/webhooks`, {
        method: "POST",
        body: JSON.stringify({ name, avatar: null })
      });
      const data = await response.json();
      if (!response.ok) {
        res.status(response.status).json({
          ok: false,
          message: data?.message || "El bot no puede crear webhooks (necesita permiso Gestionar webhooks)."
        });
        return;
      }
      res.json({ ok: true, id: data.id, name: data.name, url: data.url, channelId: data.channel_id });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : "Error con Discord." });
    }
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta API no encontrada." });
  });
  if (!IS_PROD) {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.ASTRA_DIST_DIR ? import_path.default.resolve(process.env.ASTRA_DIST_DIR) : import_path.default.resolve(__dirname, "dist");
    app.use(import_express.default.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(import_path.default.join(distDir, "index.html"));
    });
  }
  const MULTER_LIMIT_STATUS = {
    LIMIT_FILE_SIZE: 413,
    LIMIT_FIELD_VALUE: 413,
    LIMIT_FILE_COUNT: 400,
    LIMIT_FIELD_COUNT: 400,
    LIMIT_PART_COUNT: 400,
    LIMIT_UNEXPECTED_FILE: 400
  };
  app.use(
    "/api",
    (err, _req, res, _next) => {
      const status = err.code && MULTER_LIMIT_STATUS[err.code] || (typeof err.status === "number" ? err.status : 500);
      const message = err.code === "LIMIT_FILE_SIZE" ? "La partici\xF3n supera el l\xEDmite m\xE1ximo permitido por el servidor proxy." : err.message || "Error interno en el proxy de Discord.";
      res.status(status).json({ error: message, code: err.code });
    }
  );
  const BIND_HOST = String(process.env.ASTRA_BIND_HOST || "0.0.0.0").trim() || "0.0.0.0";
  app.listen(PORT, BIND_HOST, () => {
    console.log(`Astra Drive Express Server listening on http://${BIND_HOST}:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start Disbox server:", err);
  process.exit(1);
});
