//! Video downloader (desktop): drives yt-dlp, with Deno as the JavaScript
//! runtime YouTube needs.
//!
//! Neither tool ships with the app. They are fetched on first use from their
//! official GitHub releases, checked against the published SHA-256, and kept in
//! the app data folder. The webview sends a link and a choice, never arguments.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;

const YTDLP_BASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
const DENO_BASE: &str = "https://github.com/denoland/deno/releases/latest/download";
const MAX_DOWNLOAD: u64 = 300 * 1024 * 1024;

/// Release file names for this machine: (yt-dlp binary, Deno zip).
fn assets() -> Option<(&'static str, &'static str)> {
  Some(match (std::env::consts::OS, std::env::consts::ARCH) {
    ("macos", "aarch64") => ("yt-dlp_macos", "deno-aarch64-apple-darwin.zip"),
    ("macos", "x86_64") => ("yt-dlp_macos", "deno-x86_64-apple-darwin.zip"),
    ("windows", "x86_64") => ("yt-dlp.exe", "deno-x86_64-pc-windows-msvc.zip"),
    ("windows", "aarch64") => ("yt-dlp_arm64.exe", "deno-aarch64-pc-windows-msvc.zip"),
    ("linux", "x86_64") => ("yt-dlp_linux", "deno-x86_64-unknown-linux-gnu.zip"),
    ("linux", "aarch64") => ("yt-dlp_linux_aarch64", "deno-aarch64-unknown-linux-gnu.zip"),
    _ => return None,
  })
}

fn exe(dir: &Path, name: &str) -> PathBuf {
  dir.join(if cfg!(windows) { format!("{name}.exe") } else { name.to_string() })
}

pub fn tools_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  use tauri::Manager;
  Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("downloader"))
}

/// Pull a file's SHA-256 out of a checksum listing. Handles `hash  name` lines
/// and the PowerShell `Hash : ...` layout Deno publishes for Windows.
fn find_sha256(listing: &str, name: &str) -> Option<String> {
  let is_hash = |s: &str| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit());
  for line in listing.lines() {
    let mut w = line.split_whitespace();
    match (w.next(), w.next(), w.next()) {
      (Some(h), Some(n), None) if is_hash(h) && n.trim_start_matches('*') == name => return Some(h.to_lowercase()),
      (Some("Hash"), Some(":"), Some(h)) if is_hash(h) && listing.contains(name) => return Some(h.to_lowercase()),
      _ => {}
    }
  }
  None
}

async fn fetch(client: &reqwest::Client, url: &str, progress: &(dyn Fn(u64, u64) + Send + Sync)) -> Result<Vec<u8>, String> {
  let mut res = client.get(url).send().await.and_then(|r| r.error_for_status()).map_err(|e| format!("download failed: {e}"))?;
  let total = res.content_length().unwrap_or(0);
  let mut buf = Vec::with_capacity(total.min(MAX_DOWNLOAD) as usize);
  while let Some(chunk) = res.chunk().await.map_err(|e| format!("download interrupted: {e}"))? {
    buf.extend_from_slice(&chunk);
    if buf.len() as u64 > MAX_DOWNLOAD { return Err("download is unexpectedly large".into()); }
    progress(buf.len() as u64, total);
  }
  Ok(buf)
}

fn verified(bytes: Vec<u8>, listing: &str, name: &str) -> Result<Vec<u8>, String> {
  let want = find_sha256(listing, name).ok_or("no published checksum found for this file")?;
  let got: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
  if got == want { Ok(bytes) } else { Err(format!("{name} failed its checksum and was discarded. Please try again.")) }
}

/// Write beside the target and rename, so a crash can't leave half a program.
fn put_program(path: &Path, bytes: &[u8]) -> Result<(), String> {
  let tmp = path.with_extension("new");
  std::fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
  #[cfg(unix)]
  {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
  }
  std::fs::rename(&tmp, path).map_err(|e| format!("could not install (is a download running?): {e}"))
}

pub async fn install(dir: &Path, progress: &(dyn Fn(&str, u64, u64) + Send + Sync)) -> Result<String, String> {
  let (ytdlp, deno) = assets().ok_or("the downloader is not available for this computer type")?;
  std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
  let client = reqwest::Client::builder().user_agent("DevToolbox").connect_timeout(std::time::Duration::from_secs(20)).build().map_err(|e| e.to_string())?;
  let quiet = |_: u64, _: u64| {};
  let text = |b: Vec<u8>| String::from_utf8_lossy(&b).into_owned();

  if !exe(dir, "deno").is_file() {
    let sums = text(fetch(&client, &format!("{DENO_BASE}/{deno}.sha256sum"), &quiet).await?);
    let zip = verified(fetch(&client, &format!("{DENO_BASE}/{deno}"), &|a, b| progress("Deno", a, b)).await?, &sums, deno)?;
    let mut archive = zip::ZipArchive::new(std::io::Cursor::new(zip)).map_err(|e| e.to_string())?;
    let mut inner = archive.by_name(if cfg!(windows) { "deno.exe" } else { "deno" }).map_err(|e| e.to_string())?;
    let mut bin = Vec::new();
    inner.read_to_end(&mut bin).map_err(|e| e.to_string())?;
    put_program(&exe(dir, "deno"), &bin)?;
  }

  let sums = text(fetch(&client, &format!("{YTDLP_BASE}/SHA2-256SUMS"), &quiet).await?);
  let current = std::fs::read(exe(dir, "yt-dlp")).ok().filter(|_| installed(dir).is_some());
  if let Some(version) = current.and_then(|b| verified(b, &sums, ytdlp).ok()).and_then(|_| installed(dir)) {
    std::fs::write(dir.join("version.txt"), &version).map_err(|e| e.to_string())?;   // its date says when we last looked
    return Ok(version);
  }
  let bin = verified(fetch(&client, &format!("{YTDLP_BASE}/{ytdlp}"), &|a, b| progress("yt-dlp", a, b)).await?, &sums, ytdlp)?;

  // The new copy has to start before it replaces a working one. The version is
  // saved because each start costs a few seconds, too slow for a status check.
  let next = exe(dir, "yt-dlp-next");
  put_program(&next, &bin)?;
  let program = next.clone();
  let out = tauri::async_runtime::spawn_blocking(move || quiet_command(&program).arg("--version").output())
    .await.map_err(|e| e.to_string())?.map_err(|e| format!("yt-dlp would not start: {e}"))?;
  if !out.status.success() { return Err(format!("yt-dlp would not start: {}", String::from_utf8_lossy(&out.stderr).trim())); }
  let version = String::from_utf8_lossy(&out.stdout).trim().to_string();
  std::fs::rename(&next, exe(dir, "yt-dlp")).map_err(|e| format!("could not install (is a download running?): {e}"))?;
  std::fs::write(dir.join("version.txt"), &version).map_err(|e| e.to_string())?;
  Ok(version)
}

/// Installed yt-dlp version, or None when setup hasn't finished.
pub fn installed(dir: &Path) -> Option<String> {
  if !exe(dir, "yt-dlp").is_file() || !exe(dir, "deno").is_file() { return None; }
  std::fs::read_to_string(dir.join("version.txt")).ok()
}

// One install at a time: leaving and reopening the page must not start a second.
static INSTALLING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
const CHECK_EVERY: std::time::Duration = std::time::Duration::from_secs(3 * 24 * 3600);

fn check_due(dir: &Path) -> bool {
  let age = std::fs::metadata(dir.join("version.txt")).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
  age.is_none_or(|a| a > CHECK_EVERY)
}

fn quiet_command(program: &Path) -> Command {
  let mut cmd = Command::new(program);
  cmd.stdin(Stdio::null());
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
  }
  // own process group, so cancelling also stops the helpers yt-dlp starts
  #[cfg(unix)]
  {
    use std::os::unix::process::CommandExt;
    cmd.process_group(0);
  }
  cmd
}

fn check_url(url: &str) -> Result<String, String> {
  let u = reqwest::Url::parse(url.trim()).map_err(|_| "That is not a valid link")?;
  if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none() { return Err("Only http and https links are supported".into()); }
  Ok(u.to_string())
}

/// Arguments every call shares. The user's own yt-dlp config is ignored: it
/// could change the output or run commands.
fn base_args(dir: &Path) -> Vec<String> {
  let mut a: Vec<String> = ["--ignore-config", "--no-playlist", "--playlist-items", "1", "--encoding", "utf-8", "--socket-timeout", "30"].map(String::from).into();
  a.push("--js-runtimes".into());
  a.push(format!("deno:{}", exe(dir, "deno").display()));
  a.push("--cache-dir".into());
  a.push(dir.join("cache").display().to_string());
  a
}

/// yt-dlp's own explanation, without its prefixes and bug-report boilerplate.
fn error_line(stderr: &str) -> String {
  let line = stderr.lines().rev().find(|l| l.starts_with("ERROR:")).or_else(|| stderr.lines().rev().find(|l| !l.trim().is_empty())).unwrap_or("yt-dlp failed");
  let msg = line.trim_start_matches("ERROR:").split("; please report this issue").next().unwrap_or(line).trim();
  msg.chars().take(500).collect()
}

// ── Probe ───────────────────────────────────────────────────────────────────

#[derive(Serialize, Debug, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Quality {
  id: String,
  width: u64,
  height: u64,
  fps: u64,
  codec: String,
  hdr: bool,
  size: Option<u64>,
  has_audio: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VideoInfo {
  title: String,
  uploader: String,
  duration: Option<f64>,
  thumbnail: String,
  live: bool,
  from_playlist: bool,
  has_audio: bool,
  qualities: Vec<Quality>,
}

fn codec_name(c: &str) -> &str {
  match c.split('.').next().unwrap_or(c) {
    "avc1" | "avc3" | "h264" => "H.264",
    "hev1" | "hvc1" | "h265" | "hevc" => "H.265",
    "vp9" | "vp09" => "VP9",
    "vp8" | "vp08" => "VP8",
    "av01" | "av1" => "AV1",
    other => other,
  }
}

// Ids go into yt-dlp's format expression, where + / [ ] ( ) , are operators.
fn format_id_ok(id: &str) -> bool {
  !id.is_empty() && id.len() <= 100 && !id.starts_with('-') && id.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
}

fn parse_info(json: &serde_json::Value) -> Result<VideoInfo, String> {
  let from_playlist = json["_type"] == "playlist";
  let v = if from_playlist { json["entries"].get(0).filter(|e| !e.is_null()).ok_or("No video found at this link")? } else { json };
  let s = |k: &str| v[k].as_str().unwrap_or("").to_string();
  let codec = |f: &serde_json::Value, k: &str| f[k].as_str().filter(|c| *c != "none").map(String::from);

  let formats = v["formats"].as_array().cloned().unwrap_or_default();
  let mut best: HashMap<(u64, u64, String, bool), (f64, Quality)> = HashMap::new();
  let mut has_audio = false;
  for f in &formats {
    let id = f["format_id"].as_str().unwrap_or("");
    let height = f["height"].as_u64().unwrap_or(0);
    let audio = codec(f, "acodec").is_some();
    has_audio |= audio;
    // some sites omit codecs; a height still means there is a picture
    let picture = f["vcodec"].as_str() != Some("none") && f["ext"] != "mhtml";
    if !picture || height == 0 || !format_id_ok(id) || f["has_drm"] == true { continue; }
    let hdr = f["dynamic_range"].as_str().is_some_and(|d| d != "SDR");
    let q = Quality {
      id: id.into(), width: f["width"].as_u64().unwrap_or(0), height,
      fps: f["fps"].as_f64().unwrap_or(0.0).round() as u64,
      codec: codec(f, "vcodec").map(|c| codec_name(&c).to_string()).unwrap_or_default(),
      hdr, size: f["filesize"].as_u64().or_else(|| f["filesize_approx"].as_f64().map(|n| n as u64)), has_audio: audio,
    };
    // same picture offered several times: keep the best bitrate
    let rate = f["tbr"].as_f64().or(f["vbr"].as_f64()).unwrap_or(0.0);
    let key = (height, q.fps, q.codec.clone(), hdr);
    if best.get(&key).is_none_or(|(r, _)| rate > *r) { best.insert(key, (rate, q)); }
  }
  let mut qualities: Vec<Quality> = best.into_values().map(|(_, q)| q).collect();
  let rank = |c: &str| ["H.264", "H.265", "VP9", "AV1"].iter().position(|x| *x == c).unwrap_or(9);
  qualities.sort_by(|a, b| (b.height, b.fps, b.hdr).cmp(&(a.height, a.fps, a.hdr)).then(rank(&a.codec).cmp(&rank(&b.codec))));
  if qualities.is_empty() && !has_audio && formats.is_empty() { return Err("No downloadable video found at this link".into()); }

  Ok(VideoInfo {
    title: s("title"),
    uploader: [s("uploader"), s("channel")].into_iter().find(|x| !x.is_empty()).unwrap_or_default(),
    duration: v["duration"].as_f64(),
    thumbnail: s("thumbnail"),
    live: v["is_live"] == true,
    from_playlist, has_audio, qualities,
  })
}

pub fn probe(dir: &Path, url: &str) -> Result<VideoInfo, String> {
  let url = check_url(url)?;
  if installed(dir).is_none() { return Err("The downloader is not set up yet".into()); }
  let out = quiet_command(&exe(dir, "yt-dlp")).args(base_args(dir)).args(["-J", "--no-warnings", "--"]).arg(url)
    .output().map_err(|e| format!("yt-dlp would not start: {e}"))?;
  if !out.status.success() { return Err(error_line(&String::from_utf8_lossy(&out.stderr))); }
  parse_info(&serde_json::from_slice(&out.stdout).map_err(|_| "yt-dlp returned an unreadable answer")?)
}

// ── Download ────────────────────────────────────────────────────────────────

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Choice {
  /// One exact quality from the probe.
  Video { format: String },
  /// Best picture up to a height (0 = no limit), for callers that didn't probe.
  Best { height: u32 },
  Mp3,
  M4a,
}

#[derive(Serialize, Clone, Debug)]
pub struct Progress { pub stage: &'static str, pub done: f64, pub total: f64, pub speed: f64, pub eta: f64 }

fn choice_args(c: &Choice) -> Result<Vec<String>, String> {
  let video = |sel: String| vec!["-f".to_string(), sel, "--merge-output-format".into(), "mp4/mkv".into()];
  Ok(match c {
    Choice::Video { format } => {
      if !format_id_ok(format) { return Err("unknown quality".into()); }
      // a format that already has sound must not get a second track
      video(format!("{format}[acodec!=none][vcodec!=none]/{format}+bestaudio[ext=m4a]/{format}+bestaudio/{format}"))
    }
    Choice::Best { height } => {
      let cap = if *height == 0 { String::new() } else { format!("[height<={height}]") };
      video(format!("bestvideo{cap}+bestaudio/best{cap}"))
    }
    Choice::Mp3 | Choice::M4a => vec!["-f".into(), "bestaudio[ext=m4a]/bestaudio/best".into()],
  })
}

fn parse_progress(line: &str) -> Option<Progress> {
  let mut n = line.strip_prefix("DTPROG|")?.split('|').map(|x| x.trim().parse::<f64>().unwrap_or(0.0));
  let (done, exact, est, speed, eta) = (n.next()?, n.next()?, n.next()?, n.next()?, n.next()?);
  Some(Progress { stage: "download", done, total: if exact > 0.0 { exact } else { est }, speed, eta })
}

/// Running downloads: caller's id -> process id. 0 means cancelled.
static RUNNING: Mutex<Option<HashMap<String, u32>>> = Mutex::new(None);

fn running<T>(f: impl FnOnce(&mut HashMap<String, u32>) -> T) -> T {
  let mut g = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
  f(g.get_or_insert_with(HashMap::new))
}

fn stop(pid: u32) {
  #[cfg(unix)]
  let _ = Command::new("kill").args(["-TERM", "--", &format!("-{pid}")]).status();
  #[cfg(windows)]
  {
    use std::os::windows::process::CommandExt;
    let _ = Command::new("taskkill").args(["/T", "/F", "/PID", &pid.to_string()]).creation_flags(0x0800_0000).status();
  }
}

pub fn cancel(id: &str) {
  if let Some(pid) = running(|m| m.get_mut(id).map(|p| std::mem::replace(p, 0))).filter(|p| *p != 0) { stop(pid); }
}

/// Nothing keeps downloading after the app quits.
pub fn cancel_all() {
  for pid in running(|m| m.drain().map(|(_, p)| p).collect::<Vec<_>>()) { if pid != 0 { stop(pid); } }
}

/// First free name: `a.mp3`, `a (2).mp3`, ...
fn free_path(p: PathBuf) -> PathBuf {
  if !p.exists() { return p; }
  let stem = p.file_stem().unwrap_or_default().to_string_lossy().into_owned();
  let ext = p.extension().unwrap_or_default().to_string_lossy().into_owned();
  (2..).map(|n| p.with_file_name(format!("{stem} ({n}).{ext}"))).find(|c| !c.exists()).unwrap()
}

/// Blocking. Returns the finished file's path.
pub fn download(dir: &Path, id: &str, url: &str, choice: &Choice, dest: &Path, on: &dyn Fn(Progress)) -> Result<String, String> {
  let url = check_url(url)?;
  if installed(dir).is_none() { return Err("The downloader is not set up yet".into()); }
  if !dest.is_dir() { return Err("The save folder does not exist".into()); }

  let audio = matches!(choice, Choice::Mp3 | Choice::M4a);
  let name = if audio { "%(title).150B [%(id)s].%(ext)s" } else { "%(title).150B [%(id)s] %(height)sp.%(ext)s" };
  let mut cmd = quiet_command(&exe(dir, "yt-dlp"));
  cmd.args(base_args(dir)).args(choice_args(choice)?)
    .args(["--newline", "--progress", "--no-overwrites", "--no-mtime"])
    .args(["--progress-template", "download:DTPROG|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s"])
    .args(["--print", "after_move:DTFILE|%(filepath)s"])
    .arg("-P").arg(dest).args(["-o", name]);
  let ffmpeg = crate::ffmpeg_program();
  if Path::new(&ffmpeg).is_absolute() { cmd.arg("--ffmpeg-location").arg(&ffmpeg); }
  cmd.arg("--").arg(url).stdout(Stdio::piped()).stderr(Stdio::piped());

  let mut child = cmd.spawn().map_err(|e| format!("yt-dlp would not start: {e}"))?;
  running(|m| m.insert(id.into(), child.id()));
  let mut err = child.stderr.take().unwrap();
  let errors = std::thread::spawn(move || { let mut b = Vec::new(); let _ = err.read_to_end(&mut b); String::from_utf8_lossy(&b).into_owned() });

  let mut file = None;
  let mut last = std::time::Instant::now() - std::time::Duration::from_secs(1);
  for line in BufReader::new(child.stdout.take().unwrap()).split(b'\n').map_while(Result::ok) {
    let line = String::from_utf8_lossy(&line);
    let line = line.trim_end();
    if let Some(p) = line.strip_prefix("DTFILE|") { file = Some(PathBuf::from(p)); }
    else if let Some(p) = parse_progress(line) {
      if last.elapsed().as_millis() >= 200 || (p.total > 0.0 && p.done >= p.total) { last = std::time::Instant::now(); on(p); }
    }
  }
  let status = child.wait().map_err(|e| e.to_string());
  let cancelled = running(|m| m.remove(id)).is_none_or(|p| p == 0);
  let stderr = errors.join().unwrap_or_default();
  if cancelled { return Err("Cancelled".into()); }
  if !status?.success() { return Err(error_line(&stderr)); }
  let file = file.filter(|f| f.is_file()).ok_or("The download finished but the file was not found")?;

  let want = match choice { Choice::Mp3 => "mp3", Choice::M4a => "m4a", _ => return Ok(file.to_string_lossy().into_owned()) };
  if file.extension().is_some_and(|e| e == want) { return Ok(file.to_string_lossy().into_owned()); }
  on(Progress { stage: "convert", done: 0.0, total: 0.0, speed: 0.0, eta: 0.0 });
  let out = free_path(file.with_extension(want));
  let codec: &[&str] = if want == "mp3" { &["-c:a", "libmp3lame", "-q:a", "0"] } else { &["-c:a", "aac", "-b:a", "192k"] };
  let r = crate::ffmpeg_cmd().args(["-v", "error", "-n", "-i"]).arg(&file).arg("-vn").args(codec).arg(&out).output().map_err(|e| format!("failed to run ffmpeg: {e}"))?;
  if !r.status.success() {
    let _ = std::fs::remove_file(&out);
    return Err(format!("Saved the original audio, but converting it failed: {}", String::from_utf8_lossy(&r.stderr).trim()));
  }
  let _ = std::fs::remove_file(&file);
  Ok(out.to_string_lossy().into_owned())
}

// ── Commands ────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn dl_status(app: tauri::AppHandle) -> Result<Option<String>, String> {
  Ok(installed(&tools_dir(&app)?))
}

/// Ready the downloader: installs it the first time, and after that returns at
/// once while a newer yt-dlp is fetched quietly every few days.
#[tauri::command]
pub async fn dl_prepare(app: tauri::AppHandle) -> Result<String, String> {
  use tauri::Emitter;
  let dir = tools_dir(&app)?;
  if let Some(version) = installed(&dir) {
    if check_due(&dir) { tauri::async_runtime::spawn(async move { let _ = dl_update(app).await; }); }
    return Ok(version);
  }
  let _one = INSTALLING.lock().await;
  if let Some(version) = installed(&dir) { return Ok(version); }
  let _ = app.emit("dl-setup", serde_json::json!({ "name": "Deno", "done": 0, "total": 0 }));   // shows the loader while connecting
  install(&dir, &move |name, done, total| { let _ = app.emit("dl-setup", serde_json::json!({ "name": name, "done": done, "total": total })); }).await
}

/// Fetch a newer yt-dlp if there is one. Returns the version now installed.
#[tauri::command]
pub async fn dl_update(app: tauri::AppHandle) -> Result<String, String> {
  let dir = tools_dir(&app)?;
  let _one = INSTALLING.lock().await;
  install(&dir, &|_, _, _| {}).await
}

#[tauri::command]
pub async fn dl_probe(app: tauri::AppHandle, url: String) -> Result<VideoInfo, String> {
  let dir = tools_dir(&app)?;
  tauri::async_runtime::spawn_blocking(move || probe(&dir, &url)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn dl_download(app: tauri::AppHandle, id: String, url: String, choice: Choice, dest: String) -> Result<String, String> {
  use tauri::Emitter;
  let dir = tools_dir(&app)?;
  tauri::async_runtime::spawn_blocking(move || {
    download(&dir, &id, &url, &choice, Path::new(&dest), &|p| { let _ = app.emit("dl-progress", serde_json::json!({ "id": id, "progress": p })); })
  }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn dl_cancel(id: String) { cancel(&id); }

#[cfg(test)]
mod tests {
  use super::*;

  const H: &str = "a450f28de01bcad49005eb4a1963883e871c19a0a1f642292882e5d079f3482d";

  #[test]
  fn checksums_are_read_from_both_layouts_and_enforced() {
    assert_eq!(find_sha256(&format!("{H}  yt-dlp.exe\n{H}  yt-dlp"), "yt-dlp").as_deref(), Some(H));
    let ps = format!("\nAlgorithm : SHA256\nHash      : {}\nPath      : C:\\a\\deno-x.zip\n", H.to_uppercase());
    assert_eq!(find_sha256(&ps, "deno-x.zip").as_deref(), Some(H));
    assert_eq!(find_sha256(&ps, "other.zip"), None);
    assert!(verified(b"tampered".to_vec(), &format!("{H}  f"), "f").is_err());
    assert!(verified(b"abc".to_vec(), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  f", "f").is_ok());
    assert!(verified(b"abc".to_vec(), "", "f").is_err(), "no checksum means no install");
  }

  #[test]
  fn hostile_links_and_formats_are_refused() {
    for bad in ["file:///etc/passwd", "--exec=evil", "javascript:1", "ytsearch:cats", ""] { assert!(check_url(bad).is_err(), "{bad}"); }
    assert!(check_url(" https://example.com/v?id=1 ").is_ok());
    for bad in ["137+140", "--exec", "best[x]", "a/b", "", "a b"] { assert!(choice_args(&Choice::Video { format: bad.into() }).is_err(), "{bad}"); }
    assert!(choice_args(&Choice::Video { format: "hls-1080p_60.0".into() }).is_ok());
  }

  #[test]
  fn formats_become_a_clean_quality_list() {
    let j = serde_json::json!({ "title": "T", "duration": 10.5, "formats": [
      { "format_id": "sb0", "vcodec": "none", "acodec": "none", "ext": "mhtml", "height": 90 },
      { "format_id": "140", "vcodec": "none", "acodec": "mp4a.40.2" },
      { "format_id": "136", "vcodec": "avc1.4d", "acodec": "none", "height": 720, "width": 1280, "fps": 30, "tbr": 900.0, "filesize": 5 },
      { "format_id": "136-lo", "vcodec": "avc1.4d", "acodec": "none", "height": 720, "fps": 30, "tbr": 100.0 },
      { "format_id": "313", "vcodec": "vp9", "acodec": "none", "height": 2160, "fps": 30.0, "tbr": 9000.0 },
      { "format_id": "drm", "vcodec": "avc1", "height": 1080, "has_drm": true },
      { "format_id": "18", "vcodec": "avc1", "acodec": "mp4a", "height": 360, "fps": 25 },
    ]});
    let i = parse_info(&j).unwrap();
    assert_eq!(i.qualities.iter().map(|q| q.id.as_str()).collect::<Vec<_>>(), ["313", "136", "18"]);
    assert_eq!((i.qualities[1].codec.as_str(), i.qualities[1].size, i.has_audio), ("H.264", Some(5), true));
    assert!(i.qualities[2].has_audio && !i.from_playlist);
    assert!(parse_info(&serde_json::json!({ "_type": "playlist", "entries": [] })).is_err());
  }

  #[test]
  fn progress_and_errors_are_parsed() {
    let p = parse_progress("DTPROG|50|NA|200.0|10.5|3").unwrap();
    assert_eq!((p.done, p.total, p.speed, p.eta), (50.0, 200.0, 10.5, 3.0));
    assert!(parse_progress("[download] 5%").is_none());
    assert_eq!(error_line("WARNING: x\nERROR: [youtube] abc: Video unavailable; please report this issue on ..."), "[youtube] abc: Video unavailable");
  }

  // Real network run: cargo test --lib live_download -- --ignored --nocapture
  #[test]
  #[ignore]
  fn live_download() {
    let dir = std::env::temp_dir().join("devtoolbox-dl-test");
    let dest = dir.join("out");
    std::fs::create_dir_all(&dest).unwrap();
    if installed(&dir).is_none() { println!("installed {}", tauri::async_runtime::block_on(install(&dir, &|_, _, _| {})).unwrap()); }
    let url = std::env::var("DL_URL").unwrap_or("https://www.youtube.com/watch?v=jNQXAC9IVRw".into());
    let info = probe(&dir, &url).unwrap();
    println!("{info:#?}");
    let smallest = Choice::Video { format: info.qualities.last().unwrap().id.clone() };
    std::thread::scope(|s| {
      for c in [smallest, Choice::Mp3] {
        let (dir, dest, url) = (&dir, &dest, &url);
        s.spawn(move || {
          let f = download(dir, &format!("{c:?}"), url, &c, dest, &|_| {}).unwrap();
          println!("{f} {}", std::fs::metadata(&f).unwrap().len());
        });
      }
    });
  }
}
