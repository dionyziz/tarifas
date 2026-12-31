//! Two of the stations send AAC, which Chrome plays and its engine as it is published does not. The page asks us for every station (web/page.js); those two we unpack, the others go through as they are.
use cef::*;
use std::collections::VecDeque;
use std::io::Read;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::formats::FormatOptions;
use symphonia::core::formats::probe::Hint;
use symphonia::core::io::{MediaSourceStream, ReadOnlySource};
use symphonia::core::meta::MetadataOptions;

/// waits: where the engine wants the next bytes, how many it has room for, and whom to tell.
#[derive(Default)]
struct Pipe { dots: VecDeque<u8>, waits: Option<(usize, usize, ResourceReadCallback)>, sort: String, over: bool }
#[derive(Clone, Default)]
pub struct Station(Arc<(Mutex<Pipe>, AtomicBool)>);
impl Station {
    fn put(&self, d: &[u8]) -> bool {
        let done = { let mut p = self.0.0.lock().unwrap(); p.dots.extend(d); Self::hand(&mut p) };
        if let Some((back, n)) = done { back.cont(n); }
        !self.0.1.load(Relaxed)
    }
    fn end(&self) { let w = { let mut p = self.0.0.lock().unwrap(); p.over = true; p.waits.take() }; if let Some((_, _, back)) = w { back.cont(0); } }
    fn hand(p: &mut Pipe) -> Option<(ResourceReadCallback, i32)> {
        if p.dots.is_empty() { return None; }
        let (to, room, back) = p.waits.take()?;
        let n = room.min(p.dots.len());
        let to = unsafe { std::slice::from_raw_parts_mut(to as *mut u8, n) };
        for (t, d) in to.iter_mut().zip(p.dots.drain(..n)) { *t = d; }
        Some((back, n as i32))
    }
    /// Goes on as soon as it is known what the station sends.
    fn fetch(&self, url: String, know: Callback) {
        let to = self.clone();
        std::thread::spawn(move || {
            // the program's usual agent ends everything after a minute
            let agent: ureq::Agent = ureq::Agent::config_builder().tls_config(crate::net::tls()).timeout_connect(Some(Duration::from_secs(10))).timeout_recv_response(Some(Duration::from_secs(10))).build().into();
            let r = agent.get(&url).call();
            let sort = match &r { Ok(r) => r.headers().get("content-type").and_then(|t| t.to_str().ok()).unwrap_or("").split(';').next().unwrap_or("").to_string(), Err(e) => { println!("[radio] {url}: {e}"); String::new() } };
            let aac = sort.starts_with("audio/aac");
            to.0.0.lock().unwrap().sort = if aac { "audio/wav".into() } else { sort };
            know.cont();
            let Ok(r) = r else { return to.end() };
            let mut r = r.into_body().into_reader();
            if aac { if let Err(e) = to.unpack(r) { println!("[radio] {url}: {e}"); } return to.end(); }
            let mut d = [0; 8192];
            while let Ok(n) = r.read(&mut d) { if n == 0 || !to.put(&d[..n]) { break; } }
            to.end();
        });
    }
    fn unpack(&self, from: impl Read + Send + Sync + 'static) -> std::result::Result<(), Box<dyn std::error::Error>> {
        let from = MediaSourceStream::new(Box::new(ReadOnlySource::new(from)), Default::default());
        let mut hint = Hint::new();
        hint.with_extension("aac");
        let mut parts = symphonia::default::get_probe().probe(&hint, from, FormatOptions::default(), MetadataOptions::default())?;
        let how = parts.tracks().first().and_then(|t| t.codec_params.as_ref()).and_then(|c| c.audio()).ok_or("no sound in it")?.clone();
        let mut opens = symphonia::default::get_codecs().make_audio_decoder(&how, &AudioDecoderOptions::default())?;
        let (mut begun, mut dots) = (false, Vec::<i16>::new());
        while let Some(p) = parts.next_packet()? {
            let Ok(d) = opens.decode(&p) else { continue };
            if !begun {
                begun = true;
                let (rate, many) = (d.spec().rate(), d.spec().channels().count() as u32);
                let mut h = Vec::from(*b"RIFF\xff\xff\xff\xffWAVEfmt \x10\0\0\0\x01\0");
                h.extend((many as u16).to_le_bytes()); h.extend(rate.to_le_bytes()); h.extend((rate * many * 2).to_le_bytes()); h.extend((many as u16 * 2).to_le_bytes()); h.extend(*b"\x10\0data\xff\xff\xff\xff");
                self.put(&h);
            }
            d.copy_to_vec_interleaved(&mut dots);
            if !self.put(&dots.iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<_>>()) { break; }
        }
        Ok(())
    }
}
wrap_resource_handler! {
    pub struct Tunes { url: String, station: Station }
    impl ResourceHandler {
        fn open(&self, _r: Option<&mut Request>, now: Option<&mut i32>, back: Option<&mut Callback>) -> i32 {
            let (Some(now), Some(back)) = (now, back) else { return 0 };
            *now = 0;
            self.station.fetch(self.url.clone(), back.clone());
            1
        }
        fn response_headers(&self, r: Option<&mut Response>, many: Option<&mut i64>, _to: Option<&mut CefString>) {
            let (Some(r), Some(many)) = (r, many) else { return };
            *many = -1;
            let p = self.station.0.0.lock().unwrap();
            r.set_status(if p.sort.is_empty() { 502 } else { 200 });
            r.set_mime_type(Some(&p.sort.as_str().into()));
        }
        fn read(&self, to: *mut u8, room: i32, many: Option<&mut i32>, back: Option<&mut ResourceReadCallback>) -> i32 {
            let (Some(many), Some(back)) = (many, back) else { return 0 };
            let mut p = self.station.0.0.lock().unwrap();
            *many = 0;
            if p.dots.is_empty() && p.over { return 0; }
            p.waits = Some((to as usize, room.max(0) as usize, back.clone()));
            if let Some((_, n)) = Station::hand(&mut p) { *many = n; }
            1
        }
        fn cancel(&self) { self.station.0.1.store(true, Relaxed); self.station.0.0.lock().unwrap().waits = None; }
    }
}
pub fn tunes(url: String) -> ResourceHandler { Tunes::new(url, Station::default()) }
