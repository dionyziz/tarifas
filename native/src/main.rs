// a game opens no black window beside its own
#![cfg_attr(windows, windows_subsystem = "windows")]
mod about;
mod app;
#[cfg(feature = "wgpu")]
mod card;
#[cfg(feature = "wgpu")]
mod clear;
mod crash;
mod files;
mod film;
mod follow;
mod gl;
mod js;
mod machine;
mod net;
mod page;
mod paper;
mod play;
mod probe;
#[cfg(windows)]
mod radio;
mod stall;
#[cfg(feature = "wgpu")]
mod stripes;

/// Asked for by build.rs.
#[cfg(windows)]
#[unsafe(no_mangle)]
#[allow(non_upper_case_globals)]
#[used]
pub static NvOptimusEnablement: u32 = 1;
#[cfg(windows)]
#[unsafe(no_mangle)]
#[allow(non_upper_case_globals)]
#[used]
pub static AmdPowerXpressRequestHighPerformance: u32 = 1;

/// What tests and tools ask of the app from outside. Players get one that does not listen: with code put into it from there it would still have their leave to use the microphone.
pub fn switch(name: &str) -> Result<String, std::env::VarError> { if cfg!(feature = "players") { Err(std::env::VarError::NotPresent) } else { std::env::var(name) } }

fn main() {
    #[cfg(target_os = "linux")]
    page::helper();
    match std::env::args().nth(1).as_deref().filter(|_| !cfg!(feature = "players")) {
        #[cfg(feature = "wgpu")]
        Some("clear") => clear::run(),
        Some("play") => play::run(&std::env::args().nth(2).unwrap_or("angle".into())),
        // Finder and others hand over words of their own
        _ => app::run(),
    }
}
