//! The live stations on Windows. Edge's engine, and so WebView2, wants half a megabyte of an endless mp3 before it plays any of it (159, December 2026; Chrome does not), which is half a minute, and the game gives a station twelve seconds.
//! Pieces that the page itself hands to the player it plays at once. The page may not fetch them, because the stations do not allow other sites to, so they come through here (web/page.js).
use base64::prelude::*;
use std::io::Read;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering::Relaxed};
use std::time::Duration;

static ON: AtomicU32 = AtomicU32::new(0);
static CAME: Mutex<Vec<String>> = Mutex::new(vec![]);

/// For the page to run, on the thread of the window.
pub fn came() -> Vec<String> { std::mem::take(&mut *CAME.lock().unwrap()) }
/// Whether what the page says is about a station.
pub fn hears(s: &str) -> bool {
    if let Some((n, url)) = s.strip_prefix("radio ").and_then(|s| s.split_once(' ')) { on(n.parse().unwrap_or(0), url.into()); return true; }
    if let Some(n) = s.strip_prefix("hush ") { let _ = ON.compare_exchange(n.parse().unwrap_or(0), 0, Relaxed, Relaxed); return true; }
    false
}
fn on(n: u32, url: String) {
    ON.store(n, Relaxed);
    std::thread::spawn(move || {
        let tell = |s: String| if ON.load(Relaxed) == n { CAME.lock().unwrap().push(format!("station({n},{s})")); true } else { false };
        // the program's usual agent ends everything after a minute
        let agent: ureq::Agent = ureq::Agent::config_builder().tls_config(crate::net::tls()).timeout_connect(Some(Duration::from_secs(10))).timeout_recv_response(Some(Duration::from_secs(10))).build().into();
        let r = match agent.get(&url).call() { Ok(r) => r, Err(e) => { println!("[radio] {url}: {e}"); tell("''".into()); return; } };
        let kind: String = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").chars().filter(|c| c.is_ascii_alphanumeric() || "/+-".contains(*c)).collect();
        if !tell(format!("'{kind}'")) || kind != "audio/mpeg" { return; }
        let (mut r, mut d) = (r.into_body().into_reader(), [0; 8192]);
        loop {
            match r.read(&mut d) {
                Ok(0) | Err(_) => { tell("null,null".into()); return; }
                Ok(k) => if !tell(format!("null,'{}'", BASE64_STANDARD.encode(&d[..k]))) { return; },
            }
        }
    });
}
