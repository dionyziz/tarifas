//! Which version this is: for the game, which asks whether there is a newer one (`shell`, src/game/newer.js), and for the log.
use crate::crash::text;
use std::sync::LazyLock;
use std::sync::atomic::AtomicI32;

/// The numbers of this app's packages, which tools/version.mjs keeps.
#[cfg(target_os = "macos")]
const FILE: &str = include_str!("../versions/mac.json");
#[cfg(windows)]
const FILE: &str = include_str!("../versions/windows.json");
#[cfg(not(any(target_os = "macos", windows)))]
const FILE: &str = include_str!("../versions/linux.json");
/// Version and build. One of our own has none of them, and then never hears of a newer one, unless a test says VERSION=0.0.1.
pub static IS: LazyLock<(String, String)> = LazyLock::new(|| {
    let of = |k: &str| FILE.split(&format!("\"{k}\":")).nth(1).map(|s| s.trim_start_matches([' ', '"']).split(['"', ',', ' ', '}']).next().unwrap_or("").to_string()).unwrap_or_default();
    if cfg!(feature = "players") { (of("version"), of("build")) } else { (crate::switch("VERSION").unwrap_or("0-trial".into()), "0".into()) }
});
/// The commit of the web's code that is inside.
pub const WEBS: &str = match option_env!("WEB_COMMIT") { Some(v) => v, None => "unknown" };
const APP: &str = if cfg!(target_os = "macos") { "mac" } else { std::env::consts::OS };

/// The web view's own process, once there is one.
pub static WEB: AtomicI32 = AtomicI32::new(0);
/// For the page, before the game's code comes.
pub fn shell() -> String { format!("{{\"app\":{},\"version\":{},\"build\":{}}}", text(APP), text(&IS.0), text(&IS.1)) }

#[cfg(test)]
mod tests {
    #[test]
    fn the_file_has_both_numbers() {
        assert!(super::FILE.contains("\"version\"") && super::FILE.contains("\"build\""));
    }
}
