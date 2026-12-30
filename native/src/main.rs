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
mod stall;
#[cfg(feature = "wgpu")]
mod stripes;

/// What tests and tools ask of the app from outside. Players get one that does not listen: with code put into it from there it would still have their leave to use the microphone.
pub fn switch(name: &str) -> Result<String, std::env::VarError> { if cfg!(feature = "players") { Err(std::env::VarError::NotPresent) } else { std::env::var(name) } }

fn main() {
    match std::env::args().nth(1).as_deref().filter(|_| !cfg!(feature = "players")) {
        #[cfg(feature = "wgpu")]
        Some("clear") => clear::run(),
        Some("play") => play::run(&std::env::args().nth(2).unwrap_or("angle".into())),
        // Finder and others hand over words of their own
        _ => app::run(),
    }
}
