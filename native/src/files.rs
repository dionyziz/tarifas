//! What the game asks for by name, and what it keeps from one start to the next.
use std::path::PathBuf;
use std::sync::OnceLock;

/// repo: the web's files as they lie in the repository. out: what web/bundle.mjs has made.
pub static PLACES: OnceLock<(PathBuf, PathBuf)> = OnceLock::new();

pub use crate::follow::Got;
/// `_a/` a file by its place in the repository, `_o/` one that was made, all else from public. opened: as png, where Skia could not read it (web/bundle.mjs).
pub fn find(p: &str, opened: bool) -> Got {
    if opened && let Some(pic) = picture(p) && let g = crate::follow::file(&pic) && !matches!(g, Got::Unknown) { return g; }
    crate::follow::file(p)
}
pub fn read(p: &str, opened: bool) -> Option<Vec<u8>> { if let Got::Here(d) = find(p, opened) { Some(d) } else { None } }
/// Whether `find` would not have to wait for the net.
pub fn here(p: &str, opened: bool) -> bool { crate::follow::here(p) && (!opened || picture(p).is_none_or(|p| crate::follow::here(&p))) }
fn picture(p: &str) -> Option<String> { if p.starts_with("_o/") { None } else { Some(match p.strip_prefix("_a/") { Some(own) => format!("_o/pics/{own}.png"), None => format!("_o/pics/public/{p}.png") }) } }
/// Of those that the app came with.
pub fn own(p: &str) -> Option<Vec<u8>> { std::fs::read(own_at(p)?).ok() }
pub fn own_at(p: &str) -> Option<PathBuf> {
    // the names come from the web's code, which gets nothing outside of the game's folders
    if !std::path::Path::new(p.strip_prefix("_o/").or(p.strip_prefix("_a/")).unwrap_or(p)).components().all(|c| matches!(c, std::path::Component::Normal(_))) { return None; }
    let (repo, out) = PLACES.get()?;
    Some(match (p.strip_prefix("_o/"), p.strip_prefix("_a/")) { (Some(p), _) => out.join(p), (_, Some(p)) => repo.join(p), _ => repo.join("public").join(p) })
}
pub fn sort(p: &str) -> &'static str {
    match p.rsplit('.').next().unwrap_or("") { "html" => "text/html", "js" => "text/javascript", "css" => "text/css", "svg" => "image/svg+xml", "png" => "image/png", "avif" => "image/avif", "webp" => "image/webp", "jpg" => "image/jpeg", "woff2" => "font/woff2", "json" => "application/json", _ => "application/octet-stream" }
}

const NAME: &str = "cab.tarifas.desktop";
/// mac: which of the user's folders it is there.
#[cfg(not(target_os = "linux"))]
fn folder(mac: &str) -> PathBuf {
    let d = if cfg!(windows) { PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or(".".into())).join(NAME) } else { PathBuf::from(std::env::var("HOME").unwrap_or(".".into())).join(mac).join(NAME) };
    let _ = std::fs::create_dir_all(&d);
    d
}
/// The two places that the desktops there have agreed on (XDG Base Directory).
#[cfg(target_os = "linux")]
fn folder(mac: &str) -> PathBuf {
    let (var, or) = if mac == "Library/Logs" { ("XDG_STATE_HOME", ".local/state") } else { ("XDG_DATA_HOME", ".local/share") };
    // one that does not begin at the root is to be ignored
    let at = std::env::var_os(var).map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| PathBuf::from(std::env::var_os("HOME").unwrap_or(".".into())).join(or));
    let d = at.join(NAME);
    let _ = std::fs::create_dir_all(&d);
    d
}
/// Where the web view keeps its own things.
#[cfg(not(target_os = "macos"))]
pub fn browser() -> PathBuf { folder("").join("web") }
#[cfg(unix)]
pub fn log() -> PathBuf { folder("Library/Logs").join("log.txt") }
#[cfg(windows)]
pub fn log() -> PathBuf { folder("").join("log.txt") }
pub fn kept(name: &str) -> Option<String> { std::fs::read_to_string(folder("Library/Application Support").join(format!("{name}.json"))).ok() }
pub fn beside(name: &str) -> PathBuf { folder("Library/Application Support").join(name) }
/// A start of the app is a new window: what the last one kept only for itself is gone.
pub fn forget(name: &str) { let _ = std::fs::remove_file(folder("Library/Application Support").join(format!("{name}.json"))); }
pub fn keep(name: &str, text: &str) {
    // whole or not at all: the shift is in there
    let (to, new) = (folder("Library/Application Support").join(format!("{name}.json")), folder("Library/Application Support").join(format!("{name}.new")));
    if std::fs::write(&new, text).and_then(|_| std::fs::rename(&new, &to)).is_err() { println!("[kept] {name} cannot be written"); }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_web_s_code_stays_in_the_game_s_folders() {
        let _ = super::PLACES.set(("/app/game".into(), "/app/out".into()));
        for (p, at) in [("map/c/1_2.bin", "/app/game/public/map/c/1_2.bin"), ("_o/game.js", "/app/out/game.js"), ("_a/src/ui/style.css", "/app/game/src/ui/style.css")] { assert_eq!(super::own_at(p).unwrap(), std::path::Path::new(at)); }
        for p in ["../x", "_o/../x", "_o//etc/passwd", "_a//etc/passwd", "/etc/passwd", "a/../../../x"] { assert!(super::own_at(p).is_none(), "{p}"); }
        #[cfg(windows)]
        for p in ["..\\x", "_o/..\\x", "C:\\x", "_a/C:x", "\\\\host\\x"] { assert!(super::own_at(p).is_none(), "{p}"); }
    }
}
