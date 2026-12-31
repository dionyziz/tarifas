//! The web's page, clear, over a picture that something else draws in the same window.
//! The page says which rectangles of it can be pressed ("taken", as App/Page.swift has it on the iPhone); all the rest belongs to the street.

#[cfg(target_os = "macos")]
mod mac;
#[cfg(target_os = "macos")]
pub use mac::{Page, alone, asked_to_quit, menu, quit, served};
#[cfg(windows)]
mod win;
#[cfg(windows)]
pub use win::{Page, may_start, open, runs_already};

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
mod station;
#[cfg(target_os = "linux")]
pub use linux::{Page, apart, end, helper, known, open, runs_already};

pub type Told = Box<dyn Fn(&str)>;

/// `app.tell(text)` in the page, whatever the system calls it. (src/page/linux.rs makes it itself.)
#[cfg(target_os = "macos")]
pub const TELL: &str = "window.app = { tell: (s) => webkit.messageHandlers.app.postMessage(s) };";
#[cfg(windows)]
pub const TELL: &str = "window.app = { tell: (s) => chrome.webview.postMessage(s) };";

pub fn taken(list: &str) -> Vec<[f64; 4]> {
    list.split(';').filter_map(|r| <[f64; 4]>::try_from(r.split(',').filter_map(|n| n.parse().ok()).collect::<Vec<f64>>()).ok()).collect()
}
pub fn inside(all: &[[f64; 4]], x: f64, y: f64) -> bool {
    all.iter().any(|[l, t, w, h]| x >= *l && y >= *t && x < l + w && y < t + h)
}
