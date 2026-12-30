//! The app plays the game as the site has it now, like a browser: what it came with is only the first cache. tools/list.mjs makes the list that is behind this, for the package and with every release.
//! A version is code and map together, and one run of the app stays with one. Whatever the street needs that is not here is fetched when it is asked for. FOLLOW=off for tests that must know what they test.
use crate::files::{self, beside};
use crate::js::uptime;
use crate::net::SERVER;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering::Relaxed};
use std::sync::{LazyLock, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// What this program can do for the web's code: js::OFFERS, by name, and this number, for the day on which one of them is to do something else than before.
static OFFERS: LazyLock<u64> = LazyLock::new(|| serde_json::from_str::<Value>(include_str!("../needs.json")).ok().and_then(|v| v["needs"].as_u64()).unwrap_or(0));
/// The first question at a start, and all that may come before the first page.
const ASKS: Duration = Duration::from_millis(1500);
const START: Duration = Duration::from_secs(5);
/// Bytes that have to stay free on the disk.
const SPARE: u64 = 500 << 20;
/// Nothing of the game is larger, nor is a list.
const MOST: u64 = 64 << 20;

pub struct Entry { hash: String, size: u64, v: Option<String>, of: Option<String>, parts: Vec<(String, u64)> }
pub struct List { id: String, web: String, made: u64, needs: u64, uses: Vec<String>, ahead: Vec<String>, groups: HashMap<String, (String, u64)>, files: HashMap<String, Entry> }

fn hash(d: &[u8]) -> String { Sha256::digest(d).iter().map(|b| format!("{b:02x}")).collect() }
fn named(s: &str) -> bool { s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
/// A hash and a size, as the lists have them. Hashes become names on the disk, so nothing else may stand there.
fn pair(v: &Value) -> Option<(String, u64)> { let h = v[0].as_str()?; if named(h) { Some((h.into(), v[1].as_u64()?)) } else { None } }

impl List {
    /// Without its files: those are in lists of their own.
    fn read(text: &str) -> Option<List> {
        let v: Value = serde_json::from_str(text).ok()?;
        if v["format"] != 1 { return None; }
        let words = |k: &str| Some(v[k].as_array()?.iter().filter_map(|a| Some(a.as_str()?.to_string())).collect::<Vec<_>>());
        let groups = v["groups"].as_object()?.iter().map(|(k, g)| Some((k.clone(), pair(g)?))).collect::<Option<_>>()?;
        Some(List { id: hash(text.as_bytes()), web: v["web"].as_str()?.chars().filter(char::is_ascii_alphanumeric).take(20).collect(), made: v["made"].as_u64()?, needs: v["needs"].as_u64()?, uses: words("uses")?, ahead: words("ahead")?, groups, files: HashMap::new() })
    }
    fn add(&mut self, group: &str, d: &[u8]) -> Option<()> {
        let before = match group { "top" => String::new(), g if g.starts_with("spoken/") => "spoken/".into(), g => format!("{g}/") };
        for (name, e) in serde_json::from_slice::<serde_json::Map<String, Value>>(d).ok()? {
            let ((hash, size), more) = (pair(&e)?, &e[2]);
            let word = |k: &str| more[k].as_str().map(str::to_string);
            let parts = more["parts"].as_array().map_or(Some(vec![]), |l| l.iter().map(pair).collect())?;
            self.files.insert(format!("{before}{name}"), Entry { hash, size, v: word("v"), of: word("of"), parts });
        }
        Some(())
    }
    /// With all its lists, wherever they are.
    fn full(text: &str, lists: impl Fn(&str) -> Option<Vec<u8>>) -> Option<List> {
        let mut l = List::read(text)?;
        for (g, (id, _)) in l.groups.clone() { l.add(&g, &lists(&id)?)?; }
        Some(l)
    }
    /// The files that have to be here before anybody plays with it.
    fn first(&self) -> impl Iterator<Item = (&String, &Entry)> { self.files.iter().filter(|(p, _)| self.ahead.iter().any(|a| a == home(p))) }
}
/// As in tools/list.mjs, as far as it matters for what comes first.
fn home(p: &str) -> &str {
    if p.starts_with("_a/") || p.starts_with("_o/pics/") { return p.match_indices('/').nth(1).map_or(p, |(i, _)| &p[..i]); }
    p.rsplit_once('/').map_or("top", |(d, _)| d)
}

/// What the app came with, if it says so, and what this run plays instead.
static OWN: OnceLock<List> = OnceLock::new();
static NOW: OnceLock<Option<List>> = OnceLock::new();
/// now: the version for the next start. run: that of the last one, how far it came (`phase`) and how often it did not come far enough (`fails`). good: the last one with which somebody has driven. bad: one that did not work here. signs: who has signed them, by version, see `allowed`. made: when the newest list that we have seen was signed. off: the switch in the settings.
static STATE: LazyLock<Mutex<Value>> = LazyLock::new(|| Mutex::new(files::kept("follow").and_then(|s| serde_json::from_str(&s).ok()).filter(Value::is_object).unwrap_or(json!({}))));
fn state(change: impl FnOnce(&mut Value)) { let mut s = STATE.lock().unwrap(); change(&mut s); files::keep("follow", &s.to_string()); }
fn played() -> Option<&'static List> { NOW.get()?.as_ref() }

fn blob(id: &str) -> PathBuf { beside("game").join(&id[..2]).join(id) }
/// Looked through each time: what was fetched may have been damaged since.
fn have(id: &str) -> Option<Vec<u8>> {
    let d = std::fs::read(blob(id)).ok()?;
    if hash(&d) == id { return Some(d); }
    println!("{:8.0} [follow] {id} is damaged", uptime());
    let _ = std::fs::remove_file(blob(id));
    None
}
fn put(id: &str, d: &[u8]) -> Result<(), String> {
    static N: AtomicU32 = AtomicU32::new(0);
    let (to, new) = (blob(id), beside("game").join(format!("new-{}-{}", std::process::id(), N.fetch_add(1, Relaxed))));
    std::fs::create_dir_all(to.parent().unwrap()).and_then(|_| std::fs::write(&new, d)).and_then(|_| std::fs::rename(&new, &to)).map_err(|e| { let _ = std::fs::remove_file(&new); format!("the disk: {e}") })
}

static AGENT: LazyLock<ureq::Agent> = LazyLock::new(|| ureq::Agent::config_builder().http_status_as_error(false).tls_config(ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).build())
    .timeout_connect(Some(Duration::from_secs(8))).timeout_recv_response(Some(Duration::from_secs(15))).timeout_recv_body(Some(Duration::from_secs(120))).max_redirects(0).user_agent("tarifas-desktop").build().into());
/// Without the cookie: these files are the same for everybody. The error says whether there is no such file.
fn get(path: &str, within: Option<Duration>, most: u64) -> Result<Vec<u8>, (bool, String)> {
    let q = AGENT.get(format!("{}/{path}", *SERVER)).config().timeout_global(within).build();
    let mut r = q.call().map_err(|e| (false, e.to_string()))?;
    match r.status().as_u16() { 200 => r.body_mut().with_config().limit(most).read_to_vec().map_err(|e| (false, e.to_string())), n => Err((n == 404, format!("HTTP {n}"))) }
}
/// What lies on the site under its own hash, or at `from`.
fn part(id: &str, from: Option<&str>, size: u64) -> Result<Vec<u8>, String> {
    let d = get(&from.map_or_else(|| format!("native/{id}"), str::to_string), None, size.min(MOST) + 65536).map_err(|e| format!("{id}: {}", e.1))?;
    if hash(&d) == id { Ok(d) } else { Err(format!("{id} is something else")) }
}

/// Where a file of the game is: in what the app came with, among what was fetched, not on this machine yet, or in no list.
enum At { Own, Kept(&'static Entry), Away(&'static Entry), Unknown }
fn at(p: &str) -> At {
    let (Some(own), Some(now)) = (OWN.get(), played()) else { return At::Own };
    let Some(e) = now.files.get(p) else { return At::Unknown };
    if own.files.get(p).is_some_and(|o| o.hash == e.hash || (e.of.is_some() && o.of == e.of)) { return At::Own; }
    if blob(&e.hash).exists() { At::Kept(e) } else { At::Away(e) }
}
pub enum Got { Here(Vec<u8>), Gone, Failed, Unknown }
/// p: as in files.rs. Waits for the net if it has to.
pub fn file(p: &str) -> Got {
    match at(p) {
        At::Own => files::own(p).map_or(Got::Unknown, Got::Here),
        At::Unknown => Got::Unknown,
        At::Kept(e) => have(&e.hash).map_or_else(|| far(p, e), Got::Here),
        At::Away(e) => far(p, e),
    }
}
/// Whether there is such a file at all.
pub fn knows(p: &str) -> bool { match at(p) { At::Own => files::own_at(p).is_some_and(|p| p.exists()), At::Unknown => false, _ => true } }
pub fn page_of(city: &str) -> String { if city == "athens" { "game.js".into() } else { format!("{city}.game.js") } }
/// Whether the version that is played has the game of this city.
pub fn has(city: &str) -> bool { knows(&format!("_o/{}", page_of(city))) }
/// Whether an answer would come at once.
pub fn here(p: &str) -> bool { !matches!(at(p), At::Away(_)) }
/// Where the site has it.
fn place(p: &str, e: &Entry) -> String {
    if let Some(pic) = p.strip_prefix("_o/pics/") { format!("native-pics/{pic}") } else if p.starts_with('_') { format!("native/{}", e.hash) } else { format!("{p}{}", e.v.as_ref().map(|v| format!("?v={v}")).unwrap_or_default()) }
}
fn far(p: &str, e: &Entry) -> Got {
    match get(&place(p, e), None, e.size.min(MOST) + 65536) {
        Ok(d) if hash(&d) == e.hash => { if let Err(why) = put(&e.hash, &d) { println!("{:8.0} [follow] {why}", uptime()) } Got::Here(d) }
        // between two releases, or damaged on the way: it is not taken, and the game asks again
        Ok(_) => { println!("{:8.0} [follow] {p} is another one", uptime()); Got::Failed }
        Err((gone, why)) => { println!("{:8.0} [follow] {p}: {why}", uptime()); if gone { Got::Gone } else { Got::Failed } }
    }
}

/// The version of the web's code that is played.
#[cfg(test)]
fn web() -> &'static str { played().or(OWN.get()).map_or(crate::about::WEBS, |l| &l.web) }
/// The site has one that this program cannot play.
static OLD: AtomicBool = AtomicBool::new(false);
fn off() -> bool { SERVER.is_empty() || crate::switch("FOLLOW").is_ok_and(|s| s == "off") || STATE.lock().unwrap()["off"] == true }

/// One that was made ready before, if all is there that has to be.
fn whole(id: &str) -> Option<List> {
    let (d, sign) = (have(id)?, STATE.lock().unwrap()["signs"][id].as_str().unwrap_or("").to_string());
    let text = std::str::from_utf8(&d).ok()?;
    if !allowed(&KEYS, text, &sign) { println!("{:8.0} [follow] {id} is not signed by whom we know", uptime()); return None; }
    List::full(text, have).filter(|l| l.first().all(|(p, e)| OWN.get().and_then(|o| o.files.get(p)).is_some_and(|o| o.hash == e.hash) || blob(&e.hash).exists()))
}
/// Its code is not damaged either. It is not to be had again in one piece, so this has to be known before it is played.
fn sound(l: &List) -> bool { l.first().all(|(p, e)| !p.starts_with("_o/") || OWN.get().and_then(|o| o.files.get(p)).is_some_and(|o| o.hash == e.hash) || have(&e.hash).is_some()) }
/// Before anything of the game is read. Asks the site, for a few seconds at most, and settles which version this run plays.
pub fn begin() {
    let from = Instant::now();
    let Some(dir) = files::PLACES.get().map(|p| p.1.join("list")) else { return };
    let own = std::fs::read(dir.join("now")).ok().and_then(|d| serde_json::from_slice::<Value>(&d).ok()).and_then(|v| List::full(v["list"].as_str()?, |id| std::fs::read(dir.join(id)).ok()));
    let Some(own) = own else { return println!("[follow] nothing here says what the app came with, so it stays with that") };
    let own = OWN.get_or_init(|| own);
    if KEYS.is_empty() { println!("[follow] this program knows no key, so it stays with what it came with"); let _ = NOW.set(None); return; }
    if off() { println!("[follow] switched off: {}", own.web); let _ = NOW.set(None); return; }

    let word = |s: &Value, k: &str| s[k].as_str().filter(|s| named(s)).map(str::to_string);
    let mut back = false;
    state(|s| {
        // two starts in a row that did not come as far as the street, or the queue: whatever it is, the version before did not have it
        let fell = matches!(s["phase"].as_str(), Some("starting" | "pressed")) && s["run"] == s["now"];
        let fails = if fell { s["fails"].as_u64().unwrap_or(0) + 1 } else { 0 };
        s["fails"] = json!(fails);
        if fails >= 2 && let Some(bad) = word(s, "now") {
            println!("[follow] {bad} did not reach the street twice");
            let good = word(s, "good").filter(|g| *g != bad);
            (s["bad"], s["now"], s["fails"], back) = (json!(bad), json!(good), json!(0), true);
        }
    });
    let was = word(&STATE.lock().unwrap(), "now"); // a line of its own: whole() wants the state as well, and would wait for this one for ever
    let was = was.and_then(|n| whole(&n)).filter(|l| l.made >= own.made && sound(l));
    let (id, tx) = (was.as_ref().map(|l| l.id.clone()), std::sync::mpsc::channel());
    // in a thread of its own: what does not come in time goes on for the next start
    let (until, (tx, rx)) = (from + START, tx);
    std::thread::Builder::new().name("follow".into()).spawn(move || { let _ = tx.send(look(was, Some(until))); }).unwrap();
    let new = rx.recv_timeout(START).unwrap_or_else(|_| { println!("[follow] it takes too long, and goes on beside the game"); None });
    let now = new.or(id).and_then(|id| whole(&id));
    let how = if back { "back" } else if now.is_some() { "site" } else { "own" };
    state(|s| { let id = json!(now.as_ref().map(|l| &l.id)); s["phase"] = json!("starting"); s["run"] = id.clone(); if !BUSY.load(Relaxed) { s["now"] = id; } });
    println!("[follow] {} ({how}), after {} ms", now.as_ref().unwrap_or(own).web, from.elapsed().as_millis());
    let _ = NOW.set(now);
}

static BUSY: AtomicBool = AtomicBool::new(false);
/// Asks for the newest version and makes it ready. Its name, if there is one that can be played from now on and is not the one we have. was: that one.
fn look(was: Option<List>, until: Option<Instant>) -> Option<String> {
    if BUSY.swap(true, Relaxed) { return None; }
    let r = newest(was.as_ref().or(played()), until);
    BUSY.store(false, Relaxed);
    r.unwrap_or_else(|why| { println!("{:8.0} [follow] {why}", uptime()); None })
}
fn newest(was: Option<&List>, until: Option<Instant>) -> Result<Option<String>, String> {
    if crate::machine::dear() { return Err("this connection costs money: not now".into()); }
    let own = OWN.get().ok_or("nothing to compare with")?;
    let outer = get("native.json", Some(if until.is_some() { ASKS } else { Duration::from_secs(20) }), 4 << 20).map_err(|e| format!("no list: {}", e.1))?;
    let outer: Value = serde_json::from_slice(&outer).map_err(|_| "the list cannot be read")?;
    let text = outer["list"].as_str().ok_or("the list cannot be read")?;
    let sign = outer["sign"].as_str().unwrap_or("");
    if !allowed(&KEYS, text, sign) { return Err("the list is not signed by whom we know".into()); }
    let mut l = List::read(text).ok_or("the list is of another kind")?;
    // an old list is signed as well, and whoever has the site could bring back a fault that has long been mended. Going back on purpose is signed anew, and so newer
    let seen = STATE.lock().unwrap()["made"].as_u64().unwrap_or(0);
    if l.made < seen { return Err(format!("the list of {} is older than one that was here before", l.web)); }
    state(|s| s["made"] = json!(l.made));
    let (now, bad) = { let s = STATE.lock().unwrap(); (s["now"] == l.id.as_str(), s["bad"] == l.id.as_str()) };
    if bad { return Err(format!("{} did not work here", l.web)); }
    let lacks: Vec<_> = l.uses.iter().filter(|u| !crate::js::OFFERS.contains(&u.as_str())).collect();
    OLD.store(l.needs > *OFFERS || !lacks.is_empty(), Relaxed);
    if OLD.load(Relaxed) { return Err(format!("{} needs {} {lacks:?}, and this program has {}", l.web, l.needs, *OFFERS)); }
    if l.made < own.made { return Err(format!("{} is older than what is in the app", l.web)); }
    if now && whole(&l.id).is_some() { return Ok(None); }
    if l.web == own.web && l.groups == own.groups && STATE.lock().unwrap()["now"].is_null() { return Ok(None); } // if there is a newer one here, this is the way back to what the app came with

    let lists = files::PLACES.get().ok_or("no place")?.1.join("list");
    for (g, (id, size)) in l.groups.clone() {
        let d = match have(&id) { Some(d) => d, None => { let d = std::fs::read(lists.join(&id)).ok().map_or_else(|| part(&id, None, size), Ok)?; put(&id, &d)?; d } };
        l.add(&g, &d).ok_or("one of its lists cannot be read")?;
    }
    let todo: Vec<(&String, &Entry)> = l.first().filter(|(p, e)| own.files.get(*p).is_none_or(|o| o.hash != e.hash) && !blob(&e.hash).exists()).collect();
    // the code comes in parts, and most of them are in the versions that we have
    let mut known: HashMap<&str, (&str, &List, u64, u64)> = HashMap::new();
    for from in [was, Some(own)].into_iter().flatten() { for (p, e) in &from.files { let mut at = 0; for (h, n) in &e.parts { known.insert(h, (p, from, at, *n)); at += n; } } }
    let mut want: HashMap<&str, (Option<String>, u64)> = HashMap::new();
    for (p, e) in &todo { if e.parts.is_empty() { want.insert(&e.hash, (Some(place(p, e)), e.size)); } else { want.extend(e.parts.iter().filter(|(h, _)| !known.contains_key(h.as_str())).map(|(h, n)| (h.as_str(), (None, *n)))); } }
    want.retain(|h, _| !blob(h).exists());
    let (bytes, all) = (want.values().map(|w| w.1).sum::<u64>(), todo.iter().map(|t| t.1.size).sum::<u64>());
    if let Some(free) = crate::machine::free(&beside("")) && free < bytes + all + SPARE { return Err(format!("{} MB free on the disk, too little for {}", free >> 20, l.web)); }
    println!("{:8.0} [follow] {}: {} files, for them {} to fetch, {} KB before they are packed", uptime(), l.web, todo.len(), want.len(), bytes >> 10);

    let (line, failed) = (Mutex::new(want.into_iter().collect::<Vec<_>>()), Mutex::new(None));
    // beside the game one after the other, so that the wireless and the passengers keep their line
    std::thread::scope(|s| for n in 0..if until.is_some() { 6 } else { 1 } { let (line, failed) = (&line, &failed); s.spawn(move || loop {
        if n > 0 && until.is_some_and(|u| Instant::now() > u) || failed.lock().unwrap().is_some() { return; }
        while HELD.load(Relaxed) { std::thread::sleep(Duration::from_millis(500)); }
        let Some((h, (at, n))) = line.lock().unwrap().pop() else { return };
        if until.is_none() { std::thread::sleep(Duration::from_millis(100)); }
        if let Err(e) = part(h, at.as_deref(), n).or_else(|_| part(h, at.as_deref(), n)).and_then(|d| put(h, &d)) { *failed.lock().unwrap() = Some(e); }
    }); });
    if let Some(e) = failed.into_inner().unwrap() { return Err(format!("{} is not complete: {e}", l.web)); }
    let mut read: HashMap<&str, Vec<u8>> = HashMap::new(); // the old files that parts are taken from
    for (p, e) in todo {
        if e.parts.is_empty() { continue; }
        let mut d = Vec::with_capacity(e.size.min(MOST) as usize);
        for (h, _) in &e.parts {
            let Some((of, from, at, n)) = known.get(h.as_str()) else { d.extend(have(h).ok_or("a part is gone")?); continue };
            let key = from.files[*of].hash.as_str();
            if !read.contains_key(key) { let same = own.files.get(*of).is_some_and(|o| o.hash == key); read.insert(key, if same { files::own(of) } else { have(key) }.ok_or("an old file is gone")?); }
            d.extend(read[key].get(*at as usize..(*at + *n) as usize).ok_or("an old file is another one")?);
        }
        if hash(&d) != e.hash { return Err(format!("{p} does not come out right")); }
        put(&e.hash, &d)?;
    }
    put(&l.id, text.as_bytes())?;
    state(|s| { if !s["signs"].is_object() { s["signs"] = json!({}); } s["signs"][&l.id] = json!(sign); });
    if whole(&l.id).is_none() { return Err(format!("{} is not complete", l.web)); }
    println!("{:8.0} [follow] {} is ready", uptime(), l.web);
    state(|s| s["now"] = json!(l.id));
    Ok(Some(l.id))
}
/// The keys that this program knows. Without one it stays with what it came with: whoever could change the site could otherwise have every app run what they like.
static KEYS: LazyLock<Vec<ed25519_dalek::VerifyingKey>> = LazyLock::new(|| if cfg!(test) { vec![ed25519_dalek::SigningKey::from_bytes(&[1; 32]).verifying_key()] } else { keys(include_str!("../keys.txt")) });
fn keys(text: &str) -> Vec<ed25519_dalek::VerifyingKey> {
    use base64::{Engine, prelude::BASE64_STANDARD as B};
    text.lines().filter_map(|l| ed25519_dalek::VerifyingKey::from_bytes(&B.decode(l.trim()).ok()?.try_into().ok()?).ok()).collect()
}
/// The key lies where the site cannot reach it: with the job at GitHub that makes the lists.
fn allowed(keys: &[ed25519_dalek::VerifyingKey], text: &str, sign: &str) -> bool {
    use base64::{Engine, prelude::BASE64_STANDARD as B};
    let Some(sign) = B.decode(sign).ok().and_then(|s| Some(ed25519_dalek::Signature::from_bytes(&s.try_into().ok()?))) else { return false };
    keys.iter().any(|k| k.verify_strict(text.as_bytes(), &sign).is_ok())
}

/// While a passenger or somebody on the wireless speaks.
static HELD: AtomicBool = AtomicBool::new(false);
static READY: AtomicBool = AtomicBool::new(false);
/// What web/follow.js says of the game: how far it has come (menu, pressed, good), look: a quiet moment, hold and go on: see HELD, on and off: the switch in the settings. It asks: ready, a newer one for the next start, old: see OLD, and is: where the switch stands.
pub fn hear(what: &str) -> bool {
    if let Some(city) = what.strip_prefix("has ") { return has(city); }
    match what {
        "menu" | "pressed" | "good" if NOW.get().is_some() => {
            state(|s| { s["phase"] = json!(what); if what == "good" { s["fails"] = json!(0); s["good"] = json!(played().map(|l| &l.id)); } });
            if what == "good" { std::thread::spawn(tidy); }
        }
        "look" if NOW.get().is_some() && !KEYS.is_empty() && !off() => { let _ = std::thread::Builder::new().name("follow".into()).spawn(|| if look(None, None).is_some() { READY.store(true, Relaxed) }); }
        "hold" => HELD.store(true, Relaxed),
        "go on" => HELD.store(false, Relaxed),
        "off" => state(|s| s["off"] = json!(true)),
        "on" => state(|s| s["off"] = json!(false)),
        "ready" => return READY.load(Relaxed),
        "old" => return OLD.load(Relaxed),
        "is" => return STATE.lock().unwrap()["off"] != true,
        _ => {}
    }
    false
}
/// Takes away what belongs to no version that may still be played: this one, the last good one, and the one for the next start.
fn tidy() {
    if BUSY.swap(true, Relaxed) { return; }
    let ids: Vec<String> = { let s = STATE.lock().unwrap(); ["now", "good", "run"].iter().filter_map(|k| s[*k].as_str().filter(|s| named(s)).map(str::to_string)).collect() };
    state(|s| if let Some(m) = s["signs"].as_object_mut() { m.retain(|k, _| ids.contains(k)); });
    let mut keep = HashSet::new();
    for id in ids { if let Some(l) = whole(&id) { keep.extend(l.groups.into_values().map(|g| g.0)); keep.extend(l.files.into_values().map(|e| e.hash)); keep.insert(id); } }
    let mut n = 0;
    for d in std::fs::read_dir(beside("game")).into_iter().flatten().flatten() {
        let name = d.file_name().to_string_lossy().into_owned();
        if name.starts_with("new-") && !name.starts_with(&format!("new-{}-", std::process::id())) { let _ = std::fs::remove_file(d.path()); }
        // what is young may belong to a version that is still on its way
        let old = |f: &std::fs::DirEntry| f.metadata().and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|t| t.as_secs() > 86400));
        for f in std::fs::read_dir(d.path()).into_iter().flatten().flatten() { if old(&f) && !keep.contains(&*f.file_name().to_string_lossy()) && std::fs::remove_file(f.path()).is_ok() { n += 1; } }
    }
    BUSY.store(false, Relaxed);
    if n > 0 { println!("{:8.0} [follow] {n} old files gone", uptime()); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_list_says_what_is_first_and_only_hashes_become_names() {
        let id = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let text = json!({ "format": 1, "web": "abc", "made": 5, "needs": 1, "uses": ["log"], "maps": {}, "ahead": ["_o", "top", "_a/src"], "groups": { "_o": [id, 9], "map/c": [id, 9], "spoken/a": [id, 9] } }).to_string();
        let mut l = List::read(&text).unwrap();
        for (g, files) in [("_o", json!({ "game.js": [id, 3, { "parts": [[id, 3]] }] })), ("map/c", json!({ "1_2.bin": [id, 3, { "v": "12345678" }] })), ("spoken/a", json!({ "ab.mp3": [id, 3] })), ("_a/src", json!({ "cities/athens/said.json": [id, 3] })), ("top", json!({ "x.html": [id, 3] }))] { l.add(g, files.to_string().as_bytes()).unwrap(); }
        let mut first: Vec<_> = l.first().map(|f| f.0.as_str()).collect();
        first.sort();
        assert_eq!(first, ["_a/src/cities/athens/said.json", "_o/game.js", "x.html"]);
        assert!(l.files.contains_key("spoken/ab.mp3") && l.files["map/c/1_2.bin"].v.as_deref() == Some("12345678"));
        assert!(l.add("_o", json!({ "x": ["../../../etc/passwd", 3] }).to_string().as_bytes()).is_none());
        assert!(List::read(&text.replace(id, "../../../../../../../../etc/pass")).is_none() && List::read(&text.replace("\"format\":1", "\"format\":2")).is_none());
        assert_eq!(home("_o/pics/src/a.png"), "_o/pics");
    }
    #[test]
    fn only_what_a_known_key_has_signed_is_taken() {
        use base64::{Engine, prelude::BASE64_STANDARD as B};
        use ed25519_dalek::{Signer, SigningKey};
        let (ours, old, other) = (SigningKey::from_bytes(&[1; 32]), SigningKey::from_bytes(&[2; 32]), SigningKey::from_bytes(&[3; 32]));
        let line = |k: &SigningKey| B.encode(k.verifying_key().as_bytes());
        let known = keys(&format!("# whose\n{}\n\n{}\n", line(&ours), line(&old)));
        assert_eq!(known.len(), 2);
        let (text, by) = ("{\"format\":1}", |k: &SigningKey, t: &str| B.encode(k.sign(t.as_bytes()).to_bytes()));
        assert!(allowed(&known, text, &by(&ours, text)) && allowed(&known, text, &by(&old, text)));
        assert!(!allowed(&known, text, &by(&other, text)) && !allowed(&known, "{\"format\":2}", &by(&ours, text)) && !allowed(&known, text, "") && !allowed(&[], text, &by(&ours, text)));
    }
    /// Once the second start never came past this, since the state was still held where it was wanted again. In a program of its own, because all of this is there once in each, and with a home of its own.
    #[cfg(all(unix, not(feature = "players")))]
    #[test]
    fn the_second_start_plays_what_the_first_has_fetched() {
        use base64::{Engine, prelude::BASE64_STANDARD as B};
        use ed25519_dalek::{Signer, SigningKey};
        let list = |web: &str, made: u64| json!({ "format": 1, "web": web, "made": made, "needs": 1, "uses": [], "maps": {}, "ahead": [], "groups": {} }).to_string();
        if let Ok(at) = std::env::var("SECOND_START") {
            let at = PathBuf::from(at);
            files::PLACES.set((at.clone(), at)).unwrap();
            begin();
            assert_eq!(web(), "newer");
            return;
        }
        let at = std::env::temp_dir().join(format!("second-start-{}", std::process::id()));
        std::fs::create_dir_all(at.join("list")).unwrap();
        std::fs::write(at.join("list/now"), json!({ "list": list("older", 5), "sign": "" }).to_string()).unwrap();
        let (text, home) = (list("newer", 6), at.join(files::beside("").strip_prefix(std::env::var("HOME").unwrap()).unwrap()));
        let (id, sign) = (hash(text.as_bytes()), B.encode(SigningKey::from_bytes(&[1; 32]).sign(text.as_bytes()).to_bytes()));
        std::fs::create_dir_all(home.join("game").join(&id[..2])).unwrap();
        std::fs::write(home.join("game").join(&id[..2]).join(&id), &text).unwrap();
        std::fs::write(home.join("follow.json"), json!({ "now": id, "run": id, "good": id, "phase": "good", "made": 6, "signs": { &id: sign } }).to_string()).unwrap();
        let mut run = std::process::Command::new(std::env::current_exe().unwrap()).args(["--exact", "follow::tests::the_second_start_plays_what_the_first_has_fetched"]).env("SECOND_START", &at).env("HOME", &at).env("SERVER", "http://localhost:1").spawn().unwrap();
        let end = Instant::now() + Duration::from_secs(20);
        let how = loop { if let Some(how) = run.try_wait().unwrap() { break Some(how); } if Instant::now() > end { let _ = run.kill(); break None; } std::thread::sleep(Duration::from_millis(50)); };
        let _ = std::fs::remove_dir_all(&at);
        assert!(how.expect("it hangs").success());
    }
}
