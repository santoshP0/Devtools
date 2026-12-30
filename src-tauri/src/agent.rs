// Agent access: a server on this computer only that offers the app's tools to AI
// agents, as MCP at /mcp and as plain HTTP under /v1. Off until the user turns it
// on. Tools run in the main window (src/agent); this file is the door: it checks
// who is asking, passes the call on, and decides where files may be written.
use axum::extract::{DefaultBodyLimit, Path as UrlPath, Request, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Json;
use rmcp::model::{
  CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, ListToolsResult,
  PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::{session::never::NeverSessionManager, StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
use tokio::sync::{oneshot, watch};
use tokio_util::sync::CancellationToken;

const DEFAULT_PORT: u16 = 47821;
const MAX_BODY: usize = 10 * 1024 * 1024;
const RECENT: usize = 30;
// The window answers slow calls with a job id after 45 s, so this only fires
// when it is not answering at all.
const CALL_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Serialize, Deserialize, Clone)]
struct Config { enabled: bool, port: u16, token: String, folder: PathBuf }

#[derive(Serialize, Clone)]
pub struct Entry { tool: String, ok: bool, ms: u64, at: u64 }

#[derive(Serialize, Clone)]
struct Call { id: String, name: String, args: Value }

type Send_ = Box<dyn Fn(Call) -> Result<(), String> + Send + Sync>;

pub struct Agent {
  cfg: Mutex<Config>,
  file: PathBuf,
  send: Send_,
  tools: watch::Sender<Vec<Tool>>,
  waiting: Mutex<HashMap<String, oneshot::Sender<Result<String, String>>>>,
  recent: Mutex<VecDeque<Entry>>,
  // names handed out for files that ffmpeg has not created yet
  claimed: Mutex<HashSet<PathBuf>>,
  server: Mutex<Option<CancellationToken>>,
  error: Mutex<Option<String>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> { m.lock().unwrap_or_else(|e| e.into_inner()) }

fn new_token() -> Result<String, String> {
  let mut b = [0u8; 32];
  getrandom::fill(&mut b).map_err(|e| format!("no random numbers available: {e}"))?;
  Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}

fn same(a: &[u8], b: &[u8]) -> bool {
  // no early exit, so timing says nothing about how much of a guess was right
  a.len() == b.len() && a.iter().zip(b).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// A plain file name that is safe on every system: no folders, no device names.
fn clean_name(name: &str) -> String {
  let s: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
  let s = s.trim_matches(|c: char| c == '.' || c.is_whitespace());
  let (stem, ext) = match s.rsplit_once('.') { Some((a, b)) if b.len() <= 10 => (a, format!(".{b}")), _ => (s, String::new()) };
  let stem: String = stem.chars().take(100).collect();
  let stem = if stem.is_empty() { "output".into() } else { stem };
  let first = stem.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
  let device = matches!(first.as_str(), "CON" | "PRN" | "AUX" | "NUL")
    || (first.len() == 4 && (first.starts_with("COM") || first.starts_with("LPT")) && first.ends_with(|c: char| c.is_ascii_digit()));
  format!("{}{stem}{ext}", if device { "_" } else { "" })
}

/// `a.png`, `a (2).png`, `a (3).png`, ...
fn candidates(folder: &Path, name: &str) -> impl Iterator<Item = PathBuf> {
  let p = folder.join(clean_name(name));
  let stem = p.file_stem().unwrap_or_default().to_string_lossy().into_owned();
  let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
  (1u32..).map(move |n| if n == 1 { p.clone() } else { p.with_file_name(format!("{stem} ({n}){ext}")) })
}

fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
  if let Some(d) = path.parent() { std::fs::create_dir_all(d)?; }
  let tmp = path.with_extension("tmp");
  let _ = std::fs::remove_file(&tmp);
  let mut o = std::fs::OpenOptions::new();
  o.write(true).create_new(true);
  #[cfg(unix)]
  { use std::os::unix::fs::OpenOptionsExt; o.mode(0o600); }   // it holds the token
  let mut f = o.open(&tmp)?;
  f.write_all(text.as_bytes())?;
  f.sync_all()?;
  drop(f);
  std::fs::rename(&tmp, path)
}

impl Agent {
  fn new(file: PathBuf, folder: PathBuf, send: Send_) -> Result<Arc<Self>, String> {
    let cfg = match std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()) {
      Some(c) => c,
      None => Config { enabled: false, port: DEFAULT_PORT, token: new_token()?, folder },
    };
    Ok(Arc::new(Agent {
      cfg: Mutex::new(cfg), file, send, tools: watch::channel(Vec::new()).0, waiting: Default::default(),
      recent: Default::default(), claimed: Default::default(), server: Default::default(), error: Default::default(),
    }))
  }

  fn change(&self, f: impl FnOnce(&mut Config)) -> Result<(), String> {
    let mut cfg = lock(&self.cfg);
    let mut next = cfg.clone();
    f(&mut next);
    write_private(&self.file, &serde_json::to_string_pretty(&next).map_err(|e| e.to_string())?).map_err(|e| format!("could not save the setting: {e}"))?;
    *cfg = next;
    Ok(())
  }

  fn folder(&self) -> Result<PathBuf, String> {
    let dir = lock(&self.cfg).folder.clone();
    std::fs::create_dir_all(&dir).map_err(|e| format!("could not use the output folder: {e}"))?;
    Ok(dir)
  }

  fn claim_path(&self, name: &str) -> Result<PathBuf, String> {
    let dir = self.folder()?;
    let mut claimed = lock(&self.claimed);
    let p = candidates(&dir, name).find(|p| !p.exists() && !claimed.contains(p)).unwrap();
    claimed.insert(p.clone());
    Ok(p)
  }

  fn save(&self, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let dir = self.folder()?;
    for p in candidates(&dir, name) {
      if lock(&self.claimed).contains(&p) { continue; }
      // create_new fails if anything is there, so nothing is ever replaced
      match std::fs::OpenOptions::new().write(true).create_new(true).open(&p) {
        Ok(mut f) => { f.write_all(bytes).map_err(|e| e.to_string())?; return Ok(p); }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
        Err(e) => return Err(format!("could not save the file: {e}")),
      }
    }
    unreachable!()
  }

  /// The tools, once the window has announced them.
  async fn tool_list(&self) -> Vec<Tool> {
    let mut rx = self.tools.subscribe();
    let ready = tokio::time::timeout(Duration::from_secs(10), rx.wait_for(|t| !t.is_empty())).await;
    match ready { Ok(Ok(t)) => t.clone(), _ => Vec::new() }
  }

  async fn call(&self, name: &str, args: Value) -> Result<String, String> {
    let start = std::time::Instant::now();
    let id = new_token()?;
    let (tx, rx) = oneshot::channel();
    lock(&self.waiting).insert(id.clone(), tx);
    let result = match (self.send)(Call { id: id.clone(), name: name.into(), args }) {
      Err(e) => Err(e),
      Ok(()) => match tokio::time::timeout(CALL_TIMEOUT, rx).await {
        Ok(Ok(r)) => r,
        _ => Err("DevToolbox did not answer. Its window may be reloading or busy; try again.".into()),
      },
    };
    lock(&self.waiting).remove(&id);
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    let mut recent = lock(&self.recent);
    recent.push_front(Entry { tool: name.into(), ok: result.is_ok(), ms: start.elapsed().as_millis() as u64, at });
    recent.truncate(RECENT);
    result
  }

  fn stop(&self) {
    if let Some(ct) = lock(&self.server).take() { ct.cancel(); }
  }

  /// (Re)start to match the setting. A failure is kept for the settings page.
  async fn apply(self: &Arc<Self>) {
    self.stop();
    let (enabled, port) = { let c = lock(&self.cfg); (c.enabled, c.port) };
    *lock(&self.error) = None;
    if !enabled { return; }
    // a server that was just stopped may hold the port for a moment
    let mut tries = 0;
    let listener = loop {
      match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
        Ok(l) => break l,
        Err(_) if tries < 10 => { tries += 1; tokio::time::sleep(Duration::from_millis(100)).await; }
        Err(e) => { *lock(&self.error) = Some(format!("Port {port} is not available: {e}")); return; }
      }
    };
    let ct = CancellationToken::new();
    if let Some(old) = lock(&self.server).replace(ct.clone()) { old.cancel(); }
    let app = router(self.clone(), ct.clone());
    tokio::spawn(async move { let _ = axum::serve(listener, app).with_graceful_shutdown(ct.cancelled_owned()).await; });
  }

  /// Checked on every request, so turning the server off or changing the token
  /// also shuts out connections that are already open.
  fn refuse(&self, h: &HeaderMap) -> Option<(StatusCode, &'static str)> {
    // Browsers always send Origin on these requests; agents have none. Refusing
    // all of them keeps web pages out, and the Host check stops DNS rebinding.
    if h.contains_key(header::ORIGIN) { return Some((StatusCode::FORBIDDEN, "Requests from web pages are not allowed")); }
    let host = h.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("");
    let bare = host.rsplit_once(':').map_or(host, |(n, _)| n);
    if bare != "127.0.0.1" && !bare.eq_ignore_ascii_case("localhost") { return Some((StatusCode::FORBIDDEN, "Unknown host")); }
    let cfg = lock(&self.cfg);
    if !cfg.enabled { return Some((StatusCode::SERVICE_UNAVAILABLE, "Agent access is off")); }
    let given = h.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).unwrap_or("");
    if !same(given.as_bytes(), cfg.token.as_bytes()) { return Some((StatusCode::UNAUTHORIZED, "Missing or wrong token")); }
    None
  }
}

async fn guard(State(agent): State<Arc<Agent>>, req: Request, next: Next) -> Response {
  match agent.refuse(req.headers()) {
    Some((code, why)) => (code, Json(json!({ "error": why }))).into_response(),
    None => next.run(req).await,
  }
}

async fn http_tools(State(agent): State<Arc<Agent>>) -> Json<Value> {
  Json(json!({ "tools": agent.tool_list().await }))
}

async fn http_call(State(agent): State<Arc<Agent>>, UrlPath(name): UrlPath<String>, Json(args): Json<Value>) -> Response {
  if !agent.tool_list().await.iter().any(|t| t.name == name) {
    return (StatusCode::NOT_FOUND, Json(json!({ "error": "There is no tool with that name" }))).into_response();
  }
  match agent.call(&name, args).await {
    // tools answer in text; hand JSON over as JSON
    Ok(t) => Json(json!({ "result": serde_json::from_str::<Value>(&t).ok().filter(|v| v.is_object() || v.is_array()).unwrap_or(Value::String(t)) })).into_response(),
    Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, Json(json!({ "error": e }))).into_response(),
  }
}

#[derive(Clone)]
struct Mcp(Arc<Agent>);

impl ServerHandler for Mcp {
  fn get_info(&self) -> ServerConfig {
    let mut info = ServerConfig::new(ServerCapabilities::builder().enable_tools().build());
    info.server_info = Implementation::new("devtoolbox", env!("CARGO_PKG_VERSION"));
    info.instructions = Some("Developer tools that run on the user's computer. File tools take absolute paths and save results in the user's output folder; they return the path. A slow call returns a job_id: pass it to job_status.".into());
    info
  }

  async fn list_tools(&self, _: Option<PaginatedRequestParams>, _: RequestContext<RoleServer>) -> Result<ListToolsResult, ErrorData> {
    Ok(ListToolsResult::with_all_items(self.0.tool_list().await))
  }

  async fn call_tool(&self, req: CallToolRequestParams, _: RequestContext<RoleServer>) -> Result<CallToolResponse, ErrorData> {
    if !self.0.tool_list().await.iter().any(|t| t.name == req.name) {
      return Err(ErrorData::invalid_params(format!("There is no tool named \"{}\"", req.name), None));
    }
    let args = req.arguments.map_or_else(|| json!({}), Value::Object);
    Ok(match self.0.call(&req.name, args).await {
      Ok(t) => CallToolResult::success(vec![ContentBlock::text(t)]),
      Err(e) => CallToolResult::error(vec![ContentBlock::text(e)]),
    }.into())
  }
}

fn router(agent: Arc<Agent>, ct: CancellationToken) -> axum::Router {
  let config = StreamableHttpServerConfig::default()
    .with_legacy_session_mode(false)
    .with_json_response(true)
    .with_max_request_body_bytes(MAX_BODY)
    .with_cancellation_token(ct)
    .enforce_origin_validation();
  let handler = Mcp(agent.clone());
  let mcp = StreamableHttpService::new(move || Ok(handler.clone()), Arc::new(NeverSessionManager::default()), config);
  axum::Router::new()
    .route("/v1/tools", get(http_tools))
    .route("/v1/tools/{name}", post(http_call))
    .route_service("/mcp", mcp)
    .layer(DefaultBodyLimit::max(MAX_BODY))
    .layer(axum::middleware::from_fn_with_state(agent.clone(), guard))
    .with_state(agent)
}

// ── Commands ────────────────────────────────────────────────────────────────

pub fn setup(app: &tauri::App) -> Result<(), String> {
  use tauri::{Emitter, Manager};
  let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
  let folder = app.path().download_dir().or_else(|_| app.path().home_dir()).map_err(|e| e.to_string())?.join("DevToolbox");
  let handle = app.handle().clone();
  let agent = Agent::new(dir.join("agent.json"), folder, Box::new(move |c| handle.emit_to("main", "agent-call", c).map_err(|e| e.to_string())))?;
  app.manage(agent.clone());
  tauri::async_runtime::spawn(async move { agent.apply().await });
  Ok(())
}

type Shared<'a> = tauri::State<'a, Arc<Agent>>;

#[derive(Serialize)]
pub struct Status { enabled: bool, running: bool, port: u16, token: String, folder: PathBuf, error: Option<String>, recent: Vec<Entry> }

#[tauri::command]
pub fn agent_status(agent: Shared) -> Status {
  let c = lock(&agent.cfg).clone();
  Status {
    enabled: c.enabled, port: c.port, token: c.token, folder: c.folder,
    running: lock(&agent.server).is_some(), error: lock(&agent.error).clone(), recent: lock(&agent.recent).iter().cloned().collect(),
  }
}

#[tauri::command]
pub async fn agent_configure(agent: Shared<'_>, enabled: Option<bool>, port: Option<u16>, folder: Option<PathBuf>, new_token: Option<bool>) -> Result<(), String> {
  if port.is_some_and(|p| p < 1024) { return Err("Use a port from 1024 to 65535".into()); }
  if folder.as_ref().is_some_and(|f| !f.is_absolute() || !f.is_dir()) { return Err("That folder does not exist".into()); }
  let token = if new_token == Some(true) { Some(self::new_token()?) } else { None };
  let restart = enabled.is_some() || port.is_some();
  agent.change(|c| {
    if let Some(v) = enabled { c.enabled = v; }
    if let Some(v) = port { c.port = v; }
    if let Some(v) = folder { c.folder = v; }
    if let Some(v) = token { c.token = v; }
  })?;
  if restart { agent.apply().await; }
  Ok(())
}

#[tauri::command]
pub fn agent_register(agent: Shared, tools: Vec<Tool>) { agent.tools.send_replace(tools); }

#[tauri::command]
pub fn agent_result(agent: Shared, id: String, ok: bool, text: String) {
  if let Some(tx) = lock(&agent.waiting).remove(&id) { let _ = tx.send(if ok { Ok(text) } else { Err(text) }); }
}

#[tauri::command]
pub fn agent_output_dir(agent: Shared) -> Result<PathBuf, String> { agent.folder() }

#[tauri::command]
pub fn agent_output_path(agent: Shared, name: String) -> Result<PathBuf, String> { agent.claim_path(&name) }

#[tauri::command]
pub async fn agent_save(agent: Shared<'_>, name: String, b64: String) -> Result<PathBuf, String> {
  use base64::Engine;
  let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
  agent.save(&name, &bytes)
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::Weak;

  struct Running { agent: Arc<Agent>, url: String, token: String, dir: PathBuf }
  impl Drop for Running { fn drop(&mut self) { self.agent.stop(); let _ = std::fs::remove_dir_all(&self.dir); } }

  /// A real server on a free port, with a stand-in for the window that echoes.
  async fn start(tag: &str) -> Running {
    let dir = std::env::temp_dir().join(format!("devtoolbox-agent-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let me: Arc<Mutex<Weak<Agent>>> = Default::default();
    let window = me.clone();
    let agent = Agent::new(dir.join("cfg/agent.json"), dir.join("out"), Box::new(move |c| {
      let tx = lock(&window).upgrade().and_then(|a| lock(&a.waiting).remove(&c.id)).unwrap();
      let _ = tx.send(if c.name == "fails" { Err("broken input".into()) } else { Ok(format!("echo {}", c.args)) });
      Ok(())
    })).unwrap();
    *lock(&me) = Arc::downgrade(&agent);
    let schema = json!({ "type": "object", "properties": {} });
    agent.tools.send_replace(serde_json::from_value(json!([
      { "name": "echo", "description": "Echo", "inputSchema": schema, "annotations": { "readOnlyHint": true } },
      { "name": "fails", "description": "Fail", "inputSchema": schema }
    ])).unwrap());
    agent.change(|c| { c.enabled = true; c.port = port; }).unwrap();
    agent.apply().await;
    assert_eq!(*lock(&agent.error), None);
    let token = lock(&agent.cfg).token.clone();
    Running { agent, url: format!("http://127.0.0.1:{port}"), token, dir }
  }

  #[tokio::test]
  async fn only_the_token_holder_gets_in() {
    let s = start("auth").await;
    let c = reqwest::Client::new();
    let tools = format!("{}/v1/tools", s.url);
    for path in ["/v1/tools", "/mcp", "/nothing"] {
      assert_eq!(c.get(format!("{}{path}", s.url)).send().await.unwrap().status(), 401, "{path} without a token");
    }
    assert_eq!(c.get(&tools).bearer_auth("0".repeat(64)).send().await.unwrap().status(), 401);
    assert_eq!(c.get(&tools).bearer_auth("").send().await.unwrap().status(), 401);
    for origin in ["https://evil.example", "http://localhost:5173", "null"] {
      assert_eq!(c.get(&tools).bearer_auth(&s.token).header("Origin", origin).send().await.unwrap().status(), 403, "{origin}");
    }
    assert_eq!(c.get(&tools).bearer_auth(&s.token).header("Host", "evil.example").send().await.unwrap().status(), 403);
    assert_eq!(c.get(&tools).bearer_auth(&s.token).send().await.unwrap().status(), 200);

    // same client, so the connection above is still open
    s.agent.change(|c| c.token = new_token().unwrap()).unwrap();
    assert_eq!(c.get(&tools).bearer_auth(&s.token).send().await.unwrap().status(), 401, "old token");
    let token = lock(&s.agent.cfg).token.clone();
    s.agent.change(|c| c.enabled = false).unwrap();
    assert_eq!(c.get(&tools).bearer_auth(&token).send().await.unwrap().status(), 503, "turned off");
    s.agent.apply().await;
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(reqwest::Client::new().get(&tools).send().await.is_err(), "port is closed");
  }

  #[tokio::test]
  async fn http_and_both_mcp_eras_answer() {
    let s = start("calls").await;
    let c = reqwest::Client::new();
    let call = |name: &str, body: Value| c.post(format!("{}/v1/tools/{name}", s.url)).bearer_auth(&s.token).json(&body).send();
    let r = call("echo", json!({ "a": 1 })).await.unwrap();
    assert_eq!(r.json::<Value>().await.unwrap(), json!({ "result": "echo {\"a\":1}" }));
    let r = call("fails", json!({})).await.unwrap();
    assert_eq!(r.status(), 422);
    assert_eq!(r.json::<Value>().await.unwrap()["error"], "broken input");
    assert_eq!(call("nope", json!({})).await.unwrap().status(), 404);

    let mcp = |version: &str, method: &str, name: &str, params: Value| {
      let mut r = c.post(format!("{}/mcp", s.url)).bearer_auth(&s.token)
        .header("Accept", "application/json, text/event-stream").header("MCP-Protocol-Version", version)
        .json(&json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params }));
      if version >= "2026-07-28" { r = r.header("Mcp-Method", method); if !name.is_empty() { r = r.header("Mcp-Name", name); } }
      async move { let r = r.send().await.unwrap(); let code = r.status(); let t = r.text().await.unwrap(); serde_json::from_str::<Value>(&t).unwrap_or_else(|_| panic!("{code}: {t}")) }
    };
    let old = "2025-06-18";
    let r = mcp(old, "initialize", "", json!({ "protocolVersion": old, "capabilities": {}, "clientInfo": { "name": "t", "version": "1" } })).await;
    assert_eq!(r["result"]["serverInfo"]["name"], "devtoolbox", "{r}");
    let meta = json!({ "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { "name": "t", "version": "1" }, "io.modelcontextprotocol/clientCapabilities": {} });
    for (v, meta) in [(old, json!({})), ("2026-07-28", meta)] {
      let r = mcp(v, "tools/list", "", json!({ "_meta": meta })).await;
      assert_eq!(r["result"]["tools"][0]["name"], "echo", "{v}: {r}");
      let r = mcp(v, "tools/call", "echo", json!({ "name": "echo", "arguments": { "a": 1 }, "_meta": meta })).await;
      assert_eq!(r["result"]["content"][0]["text"], "echo {\"a\":1}", "{v}: {r}");
      let r = mcp(v, "tools/call", "fails", json!({ "name": "fails", "arguments": {}, "_meta": meta })).await;
      assert_eq!(r["result"]["isError"], true, "{v}: {r}");
    }
    assert_eq!(lock(&s.agent.recent).len(), 6);
  }

  #[tokio::test]
  async fn files_stay_in_the_folder_and_are_never_replaced() {
    let s = start("files").await;
    let out = s.dir.join("out");
    assert_eq!(s.agent.save("a.txt", b"1").unwrap(), out.join("a.txt"));
    assert_eq!(s.agent.save("a.txt", b"2").unwrap(), out.join("a (2).txt"));
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"1");
    // two jobs that ask before either file exists
    assert_eq!(s.agent.claim_path("a.txt").unwrap(), out.join("a (3).txt"));
    assert_eq!(s.agent.claim_path("a.txt").unwrap(), out.join("a (4).txt"));
    assert_eq!(s.agent.save("a.txt", b"5").unwrap(), out.join("a (5).txt"));
    for bad in ["../../x.sh", "/etc/passwd", "..\\..\\x", "C:\\x.txt", "..", "", "a\0b", "~/x", "con.txt", "COM1"] {
      let p = s.agent.save(bad, b"x").unwrap();
      assert_eq!(p.parent().unwrap(), out, "{bad}");
    }
    assert_eq!(clean_name("con.txt"), "_con.txt");
    assert_eq!(clean_name("Fine name 1.2.png"), "Fine name 1.2.png");
    #[cfg(unix)]
    {
      use std::os::unix::fs::PermissionsExt;
      let mode = std::fs::metadata(s.dir.join("cfg/agent.json")).unwrap().permissions().mode();
      assert_eq!(mode & 0o777, 0o600);
    }
  }
}
