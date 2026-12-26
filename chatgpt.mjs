import { modelInfo } from "./modelInfo.mjs";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer));
const registration = new URL(
  "./.local/chatgpt-registration.json",
  import.meta.url,
);
const random = () => randomBytes(32).toString("base64url");
const failure = (message) => Object.assign(new Error(message), { status: 409 });
let pending, session, refreshing, entry;
let generation = 0;

async function keychain(host) {
  if (process.platform !== "darwin") return;
  const { Entry } = await import("@napi-rs/keyring");
  return new Entry("Sound Studio — ChatGPT", host);
}

export async function restore() {
  try {
    const record = JSON.parse(await readFile(registration, "utf8"));
    if (!record.host || !record.client || !record.sub) return;
    entry = await keychain(record.host);
    const saved = JSON.parse(entry?.getPassword() || "null");
    if (saved?.client === record.client && saved.sub === record.sub &&
        saved.access && saved.expires && Array.isArray(saved.models)) session = saved;
  } catch (e) {
    if (e.code !== "ENOENT") console.warn("无法恢复 ChatGPT 会话，请检查登录钥匙串。");
  }
}

function persist() {
  if (!entry) return false;
  try {
    entry.setPassword(JSON.stringify(session));
    return true;
  } catch {
    console.warn("无法保存 ChatGPT 会话，当前仅在内存中使用。");
    return false;
  }
}

export const planModels = () => session?.models ?? [];
export function disconnect() {
  generation++;
  pending = session = refreshing = undefined;
  try { entry?.deleteCredential(); }
  catch { throw failure("钥匙串中的会话未能清除，请解锁钥匙串并重试。"); }
}
async function save(record) {
  await mkdir(new URL(".", registration), { recursive: true, mode: 0o700 });
  await writeFile(registration, JSON.stringify(record), { mode: 0o600 });
}
export async function begin(port) {
  let record;
  try {
    record = JSON.parse(await readFile(registration, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    record = { host: "urn:uuid:" + randomUUID() };
    await save(record);
  }
  const state = random(),
    nonce = random(),
    verifier = random();
  const redirect_uri = "http://127.0.0.1:" + port + "/auth/callback";
  pending = {
    record,
    state,
    nonce,
    verifier,
    redirect_uri,
    expires: Date.now() + 600000,
  };
  const query = new URLSearchParams({
    client_id: record.client || "dynamic_agent_client",
    ...(record.client ? {} : { agent_name_hint: "Sound Studio" }),
    ext_agent_host_id: record.host,
    redirect_uri,
    state,
    nonce,
    resource,
    response_type: "code",
    scope:
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return issuer + "/api/accounts/authorize?" + query;
}
async function exchange(fields) {
  const response = await fetch(issuer + "/api/accounts/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, resource }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (data.error === "invalid_grant") {
      throw Object.assign(failure("ChatGPT 授权已失效，请重新登录。"), {revoked:true});
    }
    throw failure("ChatGPT 授权服务暂不可用，请稍后重试。");
  }
  const data = await response.json();
  if (!data.access_token || !(data.expires_in > 0))
    throw failure("未收到有效的 ChatGPT 授权。");
  return data;
}
function grants(scope) {
  return scope?.split(" ").includes("chatgpt.tokens.use.direct");
}
export async function loadPlanModels(access, request = fetch) {
  let catalog;
  try {
    catalog = await request(resource + "/models", {
      headers: { Authorization: "Bearer " + access },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw failure("身份验证成功，但连接 ChatGPT 模型目录失败，请检查网络。");
  }
  if (!catalog.ok)
    throw failure(
      "身份验证成功，但读取 ChatGPT 模型目录失败（HTTP " +
        catalog.status +
        "）。",
    );
  const result = await catalog.json().catch(() => null);
  if (!Array.isArray(result?.models))
    throw failure("身份验证成功，但 ChatGPT 模型目录格式异常。");
  const visible = result.models.filter(
    (item) => item?.visibility === "list" && typeof item.slug === "string",
  );
  if (!visible.length) throw failure("身份验证成功，但当前账号没有可见的模型。");
  return visible.map(modelInfo);
}
export async function finish(query) {
  const attempt = pending;
  const version = generation;
  if (
    !attempt ||
    attempt.expires < Date.now() ||
    query.get("state") !== attempt.state
  )
    throw failure("登录请求无效或过期。");
  pending = undefined;
  const { record, verifier, redirect_uri, nonce } = attempt;
  const client = query.get("client_id") || record.client;
  const code = query.get("code");
  if (
    query.has("error") ||
    !code ||
    !client ||
    (record.client && client !== record.client)
  )
    throw failure("授权取消或账号不匹配。");
  const data = await exchange({
    grant_type: "authorization_code",
    client_id: client,
    code,
    code_verifier: verifier,
    redirect_uri,
  });
  const { payload } = await jwtVerify(data.id_token, keys, {
    issuer,
    audience: client,
    requiredClaims: ["exp", "sub", "nonce"],
  }).catch(() => {
    throw failure("ChatGPT 身份令牌校验失败，请检查系统时间和网络后重新登录。");
  });
  if (payload.nonce !== nonce || (record.sub && record.sub !== payload.sub))
    throw failure("ChatGPT 身份校验失败。");
  await save({ ...record, client, sub: payload.sub });
  if (!grants(data.scope)) throw failure("未授予 ChatGPT 套餐使用权限。");
  const models = await loadPlanModels(data.access_token);
  const store = await keychain(record.host).catch(() => undefined);
  if (version !== generation) throw failure("登录已取消。");
  entry = store;
  session = {
    sub: payload.sub,
    models,
    catalogVersion: 2,
    client,
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
  };
  return persist();
}
async function renew(current) {
  try {
    if (!current.refresh) throw { revoked: true };
    const data = await exchange({
      grant_type: "refresh_token",
      client_id: current.client,
      refresh_token: current.refresh,
    });
    if (data.scope && !grants(data.scope)) throw { revoked: true };
    if (current !== session) throw failure("登录状态已变化。");
    current.access = data.access_token;
    current.refresh = data.refresh_token || current.refresh;
    current.expires = Date.now() + data.expires_in * 1000;
    persist();
  } catch (e) {
    if (e.revoked) {
      if (current === session) disconnect();
      throw failure("请重新登录 ChatGPT。");
    }
    throw failure("暂时无法刷新 ChatGPT 授权，已保留登录，请稍后重试。");
  } finally {
    if (current === session) refreshing = undefined;
  }
}
export async function readResult(body) {
  const stream = Readable.fromWeb(body);
  try {
    for await (const line of createInterface({
      input: stream,
      crlfDelay: Infinity,
    })) {
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.slice(5));
      if (event.type === "response.completed")
        return event.response.output
          .flatMap((item) => item.content || [])
          .filter((part) => part.type === "output_text")
          .map((part) => part.text)
          .join("");
      if (
        ["response.failed", "response.incomplete", "error"].includes(event.type)
      )
        break;
    }
    throw Error("Incomplete response");
  } finally {
    stream.destroy();
  }
}
async function getSession() {
  const current = session;
  if (!current) throw failure("请先登录 ChatGPT。");
  if (Date.now() + 30000 >= current.expires)
    await (refreshing ??= renew(current));
  if (current !== session) throw failure("登录状态已变化。");
  return current;
}

// Upgrade saved catalogs from before reasoning levels were retained.
export async function ensurePlanCatalog() {
  const current = await getSession();
  if (current.catalogVersion !== 2) {
    const models = await loadPlanModels(current.access);
    if (session !== current) throw failure("登录状态已变化。");
    current.models = models;
    current.catalogVersion = 2;
    persist();
  }
  return current.models;
}

export async function chatgpt(model, input, effort) {
  const current = await getSession();
  const send = () => fetch(resource + "/responses", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + current.access,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input,
      ...(effort ? { reasoning: { effort } } : {}),
      stream: true,
      store: false,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  const used = current.access;
  let response = await send();
  if (response.status === 401 && session === current) {
    if (used === current.access) await (refreshing ??= renew(current));
    if (session !== current) throw failure("登录状态已变化。");
    response = await send();
  }
  if (!response.ok)
    throw failure(
      "ChatGPT 请求失败 (" +
        response.status +
        ")，请检查登录、套餐额度及模型权限。",
    );
  return readResult(response.body);
}
