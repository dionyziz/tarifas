//! The way to the game's servers. A thread for each question, one for each line; what comes back waits here until the page's engine has time for it.
use crate::js::uptime;
use std::collections::BTreeMap;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Condvar, LazyLock, Mutex};
use std::time::Duration;
use tungstenite::{Message, client::IntoClientRequest, stream::MaybeTlsStream};

/// For whom, what has happened, a number (status, or why a line was closed), of which sort it is, and the bytes.
pub struct Come { pub id: f64, pub what: &'static str, pub n: i32, pub sort: String, pub d: Vec<u8> }
pub static COME: LazyLock<(Mutex<Sender<Come>>, Mutex<Receiver<Come>>)> = LazyLock::new(|| { let (a, b) = channel(); (Mutex::new(a), Mutex::new(b)) });
/// For an engine that is not the page's: only the page's looks into COME.
pub type To = Box<dyn FnOnce(Come) + Send>;
fn come(id: f64, what: &'static str, n: i32, sort: &str, d: Vec<u8>) { let _ = COME.0.lock().unwrap().send(Come { id, what, n, sort: sort.into(), d }); }

/// A few threads for what has nothing to do with the net but must not hold the game up either: files, and pictures that are opened.
type Works = LazyLock<Mutex<Sender<Box<dyn FnOnce() + Send>>>>;
static ASIDE: Works = LazyLock::new(hands);
/// And others for files that are not on this machine yet, or everything would wait for them.
static AFAR: Works = LazyLock::new(hands);
fn hands() -> Mutex<Sender<Box<dyn FnOnce() + Send>>> {
    let (to, work) = channel::<Box<dyn FnOnce() + Send>>();
    let work = std::sync::Arc::new(Mutex::new(work));
    for _ in 0..4 { let work = work.clone(); std::thread::Builder::new().name("aside".into()).spawn(move || loop { let next = work.lock().unwrap().recv(); match next { Ok(f) => f(), Err(_) => return } }).unwrap(); }
    Mutex::new(to)
}
fn aside(f: impl FnOnce() + Send + 'static) { let _ = ASIDE.lock().unwrap().send(Box::new(f)); }
/// n: 1 here it is, 0 no file of the game's, 404 the site has it no more, -1 it did not come.
pub fn fetch(id: f64, p: String, to: To) {
    use crate::files::Got;
    let work = if crate::files::here(&p, true) { &ASIDE } else { &AFAR };
    let _ = work.lock().unwrap().send(Box::new(move || {
        let (n, d) = match crate::files::find(&p, true) { Got::Here(d) => (1, d), Got::Unknown => (0, vec![]), Got::Gone => (404, vec![]), Got::Failed => (-1, vec![]) };
        to(Come { id, what: "file", n, sort: String::new(), d })
    }));
}
pub fn to_page(c: Come) { let _ = COME.0.lock().unwrap().send(c); }
pub fn open(id: f64, d: Vec<u8>) { aside(move || match crate::paper::decode(&d) { Some((w, h, sheet)) => come(id, "open", sheet as i32, &format!("{w} {h}"), vec![]), None => come(id, "open", 0, "", vec![]) }); }

// one without it opens, looks right on the first page, and nobody can play with it
const _: () = assert!(!cfg!(feature = "players") || option_env!("SERVER").is_some(), "SERVER has to say where the game is, https://..., when this is built for players");
/// https://..., or nothing: then the game plays alone. SERVER=none for that, or another address, for tests.
pub static SERVER: LazyLock<String> = LazyLock::new(|| match crate::switch("SERVER") { Ok(s) if s == "none" => String::new(), Ok(s) => s.trim_end_matches('/').into(), Err(_) => option_env!("SERVER").unwrap_or("").into() });
/// The city lies behind the web's own address there; at home it has a port for itself, and the game asks for that.
fn host(url: &str) -> &str {
    let own = url.split("//").nth(1).unwrap_or("").split(['/', '?', '#', '\\']).next().unwrap();
    // what stands before an @ is no house, but whoever reads quickly takes it for one, and would send the cookie there
    if own.contains('@') { "" } else { own.split(':').next().unwrap() }
}

/// Who we are to them is in here: kept, so that the next start is the same player.
/// One for each house: what a stand-in for tests has given us is not for the real one.
fn jar() -> String { format!("cookies-{}", host(&SERVER)) }
static JAR: LazyLock<Mutex<BTreeMap<String, String>>> = LazyLock::new(|| Mutex::new(crate::files::kept(&jar()).and_then(|s| Some(s.lines().filter_map(|l| l.split_once('=')).map(|(k, v)| (k.into(), v.into())).collect())).unwrap_or_default()));
fn cookies() -> String { JAR.lock().unwrap().iter().map(|(k, v)| format!("{k}={v}")).collect::<Vec<_>>().join("; ") }
fn took(line: &str) {
    let Some((k, v)) = line.split(';').next().unwrap().split_once('=') else { return };
    let mut jar = JAR.lock().unwrap();
    if v.is_empty() || line.to_ascii_lowercase().contains("max-age=0") { jar.remove(k.trim()); } else { jar.insert(k.trim().into(), v.trim().into()); }
    crate::files::keep(&self::jar(), &jar.iter().map(|(k, v)| format!("{k}={v}")).collect::<Vec<_>>().join("\n"));
}

pub fn tls() -> ureq::tls::TlsConfig { ureq::tls::TlsConfig::builder().provider(if cfg!(any(windows, target_os = "macos")) { ureq::tls::TlsProvider::NativeTls } else { ureq::tls::TlsProvider::Rustls }).build() }
static AGENT: LazyLock<ureq::Agent> = LazyLock::new(|| ureq::Agent::config_builder().http_status_as_error(false).tls_config(tls()).timeout_global(Some(Duration::from_secs(60))).user_agent("tarifas-desktop").build().into());
/// Where the passengers' ears are: the web's code goes there straight, with a pass for one time from our server. No other house is spoken to.
const EARS: &str = "api.elevenlabs.io";
fn abroad(url: &str) -> bool { (url.starts_with("https://") || url.starts_with("wss://")) && host(url) == EARS }
/// A city can have a door of its own beside our server's, `<city>.city.<name of the site>`, and /talk/join says when. It gets a pass in the address and not the cookie.
fn door(url: &str, site: &str) -> bool { url.starts_with("wss://") && host(url).strip_suffix(site.strip_prefix("www.").unwrap_or(site)).and_then(|h| h.strip_suffix(".city.")).is_some_and(|c| !c.is_empty() && c.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())) }
/// EARS=http://localhost:1 puts another in their place, for tests that must not cost anything, and DOOR=ws://localhost:1 one in that of a city's own, which there cannot have a certificate.
fn ears(url: &str) -> String { if let Ok(to) = crate::switch("DOOR") && door(url, host(&SERVER)) { return url.replacen(&format!("wss://{}", host(url)), &to, 1); }
    match crate::switch("EARS") { Ok(to) => url.replacen(&format!("https://{EARS}"), &to, 1).replacen(&format!("wss://{EARS}"), &to.replacen("http", "ws", 1), 1), Err(_) => url.into() } }

/// What a browser does not let a page say either.
fn reserved(k: &str) -> bool { let k = k.trim().to_ascii_lowercase(); k.starts_with("sec-") || k.starts_with("proxy-") || k.starts_with("access-control-") || ["accept-charset", "accept-encoding", "connection", "content-length", "cookie", "cookie2", "date", "dnt", "expect", "host", "keep-alive", "origin", "referer", "set-cookie", "te", "trailer", "transfer-encoding", "upgrade", "via"].contains(&k.as_str()) }
/// path: on our server, or a whole address at EARS.
pub fn ask(id: f64, method: String, path: String, heads: Vec<(String, String)>, body: Vec<u8>) {
    std::thread::spawn(move || {
        let far = abroad(&path);
        // what follows our own name without a / would be a part of it: tarifas.cab.example, or a house behind an @
        if !far && !path.starts_with('/') || ["CONNECT", "TRACE", "TRACK"].contains(&method.to_uppercase().as_str()) { return come(id, "failed", 0, "not our server", vec![]); }
        let url = if far { ears(&path) } else { format!("{}{path}", *SERVER) };
        let mut q = ureq::http::Request::builder().method(method.as_str()).uri(&url).header("origin", &*SERVER);
        if !far { q = q.header("cookie", cookies()); }
        for (k, v) in heads.iter().filter(|(k, _)| !reserved(k)) { q = q.header(k, v); }
        let r = q.body(body).map_err(|e| e.to_string()).and_then(|q| AGENT.run(q).map_err(|e| e.to_string()));
        match r {
            Ok(mut r) => {
                if !far { for c in r.headers().get_all("set-cookie") { if let Ok(c) = c.to_str() { took(c) } } }
                let sort = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
                let n = r.status().as_u16() as i32;
                // an answer of a passenger is spoken while it is still being thought of
                if method == "POST" && path.starts_with("/talk/") {
                    come(id, "head", n, &sort, vec![]);
                    let (mut from, mut d) = (r.body_mut().as_reader(), [0; 8192]);
                    loop {
                        match std::io::Read::read(&mut from, &mut d) {
                            Ok(0) => return come(id, "end", 1, "", vec![]),
                            Ok(k) => come(id, "piece", 0, "", d[..k].to_vec()),
                            Err(e) => { println!("{:8.0} [net] {path}: {e}", uptime()); return come(id, "end", 0, &e.to_string(), vec![]); }
                        }
                    }
                }
                match r.body_mut().with_config().limit(200 << 20).read_to_vec() { Ok(d) => come(id, "answer", n, &sort, d), Err(e) => come(id, "failed", 0, &e.to_string(), vec![]) }
            }
            Err(e) => { println!("{:8.0} [net] {}: {e}", uptime(), path.split('?').next().unwrap()); come(id, "failed", 0, &e, vec![]) }
        }
    });
}

/// How many of the page's last words (navigator.sendBeacon) are on their way.
static LEAVING: (Mutex<usize>, Condvar) = (Mutex::new(0), Condvar::new());
/// Nobody waits for an answer, but the program for these to have left: `settle`.
pub fn last(path: String, sort: String, body: Vec<u8>) { if !SERVER.is_empty() { tell(format!("{}/{path}", *SERVER), cookies(), sort, body) } }
fn tell(url: String, cookies: String, sort: String, body: Vec<u8>) {
    *LEAVING.0.lock().unwrap() += 1;
    std::thread::spawn(move || {
        let q = ureq::http::Request::builder().method("POST").uri(&url).header("origin", &*SERVER).header("cookie", cookies).header("content-type", sort).body(body).map_err(|e| e.to_string());
        if let Err(e) = q.and_then(|q| AGENT.run(q).map_err(|e| e.to_string())) { println!("{:8.0} [net] last words: {e}", uptime()) }
        *LEAVING.0.lock().unwrap() -= 1;
        LEAVING.1.notify_all();
    });
}
/// Waits until all of them have left, and no longer than that. Whether they have.
pub fn settle(most: Duration) -> bool { !LEAVING.1.wait_timeout_while(LEAVING.0.lock().unwrap(), most, |n| *n > 0).unwrap().1.timed_out() }

pub enum Say { Text(String), Bytes(Vec<u8>), Close }
static LINES: LazyLock<Mutex<BTreeMap<i64, Sender<Say>>>> = LazyLock::new(Default::default);
pub fn say(id: f64, what: Say) { if let Some(l) = LINES.lock().unwrap().get(&(id as i64)) { let _ = l.send(what); } }
pub fn ring(id: f64, url: String) {
    let (tx, rx) = channel();
    LINES.lock().unwrap().insert(id as i64, tx);
    std::thread::spawn(move || {
        let from = std::time::Instant::now();
        let n = line(id, &url, rx).unwrap_or_else(|e| { println!("{:8.0} [line] {e}", uptime()); 1006 });
        println!("{:8.0} [line] {n} after {} s", uptime(), from.elapsed().as_secs());
        LINES.lock().unwrap().remove(&(id as i64));
        come(id, "closed", n, "", vec![]);
    });
}
fn line(id: f64, url: &str, rx: Receiver<Say>) -> Result<i32, String> {
    // the cookie is for one house only
    let door = door(url, host(&SERVER));
    let ours = host(url) == host(&SERVER) && url.starts_with(if SERVER.starts_with("https") { "wss://" } else { "ws" });
    if !ours && !abroad(url) && !door { return Err("not our server".into()); }
    let mut q = ears(url).into_client_request().map_err(|e| e.to_string())?;
    for (k, v) in [("origin", SERVER.clone()), ("cookie", cookies()), ("user-agent", "tarifas-desktop".into())] {
        if k == "cookie" && (abroad(url) || door) { continue; }
        q.headers_mut().insert(k, v.parse().map_err(|_| "a header")?); }
    let (mut ws, _) = tungstenite::connect(q).map_err(|e| e.to_string())?;
    // one thread for both ways: it listens for a moment, then looks whether there is something to say
    let short = Some(Duration::from_millis(5));
    let _ = match ws.get_mut() { MaybeTlsStream::Plain(s) => s.set_nodelay(true).and(s.set_read_timeout(short)),
        #[cfg(not(any(windows, target_os = "macos")))]
        MaybeTlsStream::Rustls(s) => { let s = s.get_ref(); s.set_nodelay(true).and(s.set_read_timeout(short)) },
        #[cfg(any(windows, target_os = "macos"))]
        MaybeTlsStream::NativeTls(s) => { let s = s.get_ref(); s.set_nodelay(true).and(s.set_read_timeout(short)) }, _ => Ok(()) };
    come(id, "open", 0, "", vec![]);
    loop {
        match ws.read() {
            Ok(Message::Text(t)) => come(id, "text", 0, "", t.as_bytes().to_vec()),
            Ok(Message::Binary(d)) => come(id, "bytes", 0, "", d.to_vec()),
            Ok(Message::Close(why)) => return Ok(why.map_or(1005, |w| u16::from(w.code) as i32)),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(tungstenite::Error::ConnectionClosed | tungstenite::Error::AlreadyClosed) => return Ok(1000),
            Err(e) => return Err(e.to_string()),
        }
        for s in rx.try_iter() {
            let r = match s { Say::Text(t) => ws.send(Message::Text(t.into())), Say::Bytes(d) => ws.send(Message::Binary(d.into())), Say::Close => { let _ = ws.close(None); let _ = ws.flush(); return Ok(1000) } };
            match r { Err(tungstenite::Error::Io(e)) if e.kind() == std::io::ErrorKind::WouldBlock => {} Err(e) => return Err(e.to_string()), Ok(()) => {} }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::time::{Duration, Instant};
    #[test]
    fn the_end_waits_for_the_last_words_and_not_for_ever() {
        let (l, from) = (std::net::TcpListener::bind("127.0.0.1:0").unwrap(), Instant::now());
        let url = format!("http://{}/play/beat", l.local_addr().unwrap());
        super::tell(url.clone(), "who=1".into(), "application/json".into(), b"{\"gone\":1}".to_vec());
        let there = std::thread::spawn(move || {
            let (mut c, _) = l.accept().unwrap();
            let (mut all, mut d) = (vec![], [0; 4096]);
            while !all.ends_with(b"{\"gone\":1}") { let n = c.read(&mut d).unwrap(); assert!(n > 0); all.extend(&d[..n]); }
            std::thread::sleep(Duration::from_millis(200));
            c.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\n{}").unwrap();
            (String::from_utf8(all).unwrap().to_lowercase(), l)
        });
        assert!(super::settle(Duration::from_secs(5)));
        assert!(from.elapsed() >= Duration::from_millis(200));
        let (got, l) = there.join().unwrap();
        for what in ["post /play/beat", "cookie: who=1", "content-type: application/json"] { assert!(got.contains(what), "{what} in {got}"); }
        // somebody who takes the call and never answers
        super::tell(url, String::new(), "text/plain".into(), vec![1]);
        let from = Instant::now();
        assert!(!super::settle(Duration::from_millis(300)));
        assert!(from.elapsed() < Duration::from_millis(900));
        drop(l);
    }
    #[test]
    fn a_name_before_an_at_is_no_house() {
        assert_eq!(super::host("wss://www.tarifas.cab:443/city?a=b@c"), "www.tarifas.cab");
        for no in ["wss://www.tarifas.cab:x@example/", "wss://api.elevenlabs.io@example/"] { assert_eq!(super::host(no), "", "{no}"); }
        assert!(!super::abroad("https://api.elevenlabs.io:x@example/") && !super::abroad("https://api.elevenlabs.io.example/"));
    }
    #[test]
    fn a_city_s_own_door_is_ours_and_nobody_else_s() {
        for site in ["tarifas.cab", "www.tarifas.cab"] {
            for yes in ["wss://athens.city.tarifas.cab/city?who=1", "wss://athens2.city.tarifas.cab/city/athens2?who=1"] { assert!(super::door(yes, site), "{yes}"); }
            for no in ["ws://athens.city.tarifas.cab/", "wss://city.tarifas.cab/", "wss://a.b.city.tarifas.cab/", "wss://athens.city.tarifas.cab.example/", "wss://athens.city.nottarifas.cab/", "wss://athens.city.tarifas.cab@example/", "wss://athens.city.tarifas.cab:x@example/"] { assert!(!super::door(no, site), "{no}"); }
        }
    }
}
