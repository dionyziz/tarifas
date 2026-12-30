//! Writes the pictures of a ride's film down as H.264. The page draws, times and joins them (web/film.js); only the writing itself is the system's, so another one needs no more than its own `mod own` with a `begin`.
pub struct Piece { pub whole: bool, /** Millionths of a second. */ pub at: i64, pub data: Vec<u8> }
pub trait Writer {
    /// fill gets four bytes a dot, blue first, and how many bytes a line has. False: it takes no more.
    fn picture(&mut self, fill: &mut dyn FnMut(&mut [u8], usize), at: i64, whole: bool) -> bool;
    /// How many pictures it has not given back yet.
    fn waits(&self) -> usize;
    fn take(&mut self) -> Vec<Piece>;
    /// What stands at the head of the file (avcC), once there is a piece.
    fn head(&self) -> Vec<u8>;
    /// Returns when all of them are written.
    fn end(&mut self);
    fn broken(&self) -> bool;
}
pub use own::begin;
pub const ABLE: bool = cfg!(target_os = "macos");

#[cfg(target_os = "macos")]
mod own {
    use super::*;
    use std::ffi::c_void;
    use std::ptr::null;
    use std::sync::Mutex;
    type P = *const c_void;
    #[repr(C)] #[derive(Clone, Copy)]
    struct Time { value: i64, scale: i32, flags: u32, epoch: i64 }
    type Done = extern "C" fn(P, P, i32, u32, P);
    #[link(name = "VideoToolbox", kind = "framework")]
    unsafe extern "C" {
        fn VTCompressionSessionCreate(a: P, w: i32, h: i32, codec: u32, spec: P, source: P, da: P, done: Done, whose: P, out: *mut P) -> i32;
        fn VTSessionSetProperty(s: P, k: P, v: P) -> i32;
        fn VTCompressionSessionGetPixelBufferPool(s: P) -> P;
        fn VTCompressionSessionEncodeFrame(s: P, image: P, at: Time, lasts: Time, how: P, frame: P, out: *mut u32) -> i32;
        fn VTCompressionSessionCompleteFrames(s: P, until: Time) -> i32;
        fn VTCompressionSessionInvalidate(s: P);
        static kVTCompressionPropertyKey_ProfileLevel: P; static kVTProfileLevel_H264_High_AutoLevel: P; static kVTCompressionPropertyKey_AverageBitRate: P; static kVTCompressionPropertyKey_ExpectedFrameRate: P;
        static kVTCompressionPropertyKey_AllowFrameReordering: P; static kVTCompressionPropertyKey_RealTime: P;
        static kVTCompressionPropertyKey_ColorPrimaries: P; static kVTCompressionPropertyKey_TransferFunction: P; static kVTCompressionPropertyKey_YCbCrMatrix: P;
        static kVTEncodeFrameOptionKey_ForceKeyFrame: P;
    }
    #[link(name = "CoreMedia", kind = "framework")]
    unsafe extern "C" {
        fn CMSampleBufferGetFormatDescription(b: P) -> P; fn CMSampleBufferGetDataBuffer(b: P) -> P; fn CMSampleBufferGetPresentationTimeStamp(b: P) -> Time; fn CMSampleBufferGetSampleAttachmentsArray(b: P, make: u8) -> P;
        fn CMBlockBufferGetDataLength(b: P) -> usize; fn CMBlockBufferCopyDataBytes(b: P, at: usize, n: usize, to: *mut u8) -> i32; fn CMFormatDescriptionGetExtension(f: P, k: P) -> P;
        static kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms: P; static kCMSampleAttachmentKey_NotSync: P;
    }
    #[link(name = "CoreVideo", kind = "framework")]
    unsafe extern "C" {
        fn CVPixelBufferPoolCreatePixelBuffer(a: P, pool: P, out: *mut P) -> i32; fn CVPixelBufferLockBaseAddress(b: P, how: u64) -> i32; fn CVPixelBufferUnlockBaseAddress(b: P, how: u64) -> i32;
        fn CVPixelBufferGetBaseAddress(b: P) -> *mut u8; fn CVPixelBufferGetBytesPerRow(b: P) -> usize;
        static kCVPixelBufferPixelFormatTypeKey: P; static kCVImageBufferColorPrimaries_ITU_R_709_2: P; static kCVImageBufferTransferFunction_ITU_R_709_2: P; static kCVImageBufferYCbCrMatrix_ITU_R_709_2: P;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFRelease(a: P); fn CFNumberCreate(a: P, kind: isize, v: P) -> P; fn CFStringCreateWithCString(a: P, s: *const std::ffi::c_char, how: u32) -> P;
        fn CFDictionaryCreate(a: P, k: *const P, v: *const P, n: isize, kc: P, vc: P) -> P; fn CFDictionaryGetValue(d: P, k: P) -> P; fn CFArrayGetCount(a: P) -> isize; fn CFArrayGetValueAtIndex(a: P, k: isize) -> P;
        fn CFDataGetLength(d: P) -> isize; fn CFDataGetBytePtr(d: P) -> *const u8; fn CFGetTypeID(a: P) -> usize; fn CFDataGetTypeID() -> usize; fn CFBooleanGetValue(a: P) -> u8;
        static kCFBooleanTrue: P; static kCFBooleanFalse: P; static kCFTypeDictionaryKeyCallBacks: u8; static kCFTypeDictionaryValueCallBacks: u8;
    }
    fn number(n: i32) -> P { unsafe { CFNumberCreate(null(), 3, &n as *const _ as P) } }
    fn pair(k: P, v: P) -> P { unsafe { CFDictionaryCreate(null(), &k, &v, 1, &raw const kCFTypeDictionaryKeyCallBacks as P, &raw const kCFTypeDictionaryValueCallBacks as P) } }

    #[derive(Default)]
    struct Got { pieces: Vec<Piece>, head: Vec<u8>, given: usize, back: usize, fault: i32 }
    /// got lies in a box of its own: the system writes there from its own threads, until the session is gone.
    pub struct Mac { s: P, high: usize, got: Box<Mutex<Got>> }
    pub fn begin(w: i32, h: i32, rate: i32, bits: i32) -> Option<Box<dyn Writer>> {
        let got = Box::new(Mutex::new(Got::default()));
        let mut s = null();
        unsafe {
            let n = number(0x42475241); // BGRA
            let source = pair(kCVPixelBufferPixelFormatTypeKey, n);
            let e = VTCompressionSessionCreate(null(), w, h, 0x61766331, null(), source, null(), done, &*got as *const _ as P, &mut s); // avc1
            CFRelease(source); CFRelease(n);
            if e != 0 { println!("[film] the system writes no film: {e}"); return None; }
            let set = |k, v| { let e = VTSessionSetProperty(s, k, v); if e != 0 { println!("[film] a wish it does not know: {e}"); } };
            set(kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_High_AutoLevel);
            // the pieces are joined in the order in which they come
            set(kVTCompressionPropertyKey_AllowFrameReordering, kCFBooleanFalse);
            set(kVTCompressionPropertyKey_RealTime, kCFBooleanFalse);
            set(kVTCompressionPropertyKey_ColorPrimaries, kCVImageBufferColorPrimaries_ITU_R_709_2);
            set(kVTCompressionPropertyKey_TransferFunction, kCVImageBufferTransferFunction_ITU_R_709_2);
            set(kVTCompressionPropertyKey_YCbCrMatrix, kCVImageBufferYCbCrMatrix_ITU_R_709_2);
            for (k, v) in [(kVTCompressionPropertyKey_AverageBitRate, bits), (kVTCompressionPropertyKey_ExpectedFrameRate, rate)] { let n = number(v); set(k, n); CFRelease(n); }
        }
        Some(Box::new(Mac { s, high: h as usize, got }))
    }
    extern "C" fn done(whose: P, _: P, fault: i32, _: u32, b: P) {
        let got = unsafe { &*(whose as *const Mutex<Got>) };
        let mut g = got.lock().unwrap();
        g.back += 1;
        if fault != 0 || b.is_null() { if fault != 0 { g.fault = fault; } return; }
        unsafe {
            if g.head.is_empty() { g.head = head(CMSampleBufferGetFormatDescription(b)); }
            let d = CMSampleBufferGetDataBuffer(b);
            let mut data = vec![0; CMBlockBufferGetDataLength(d)];
            CMBlockBufferCopyDataBytes(d, 0, data.len(), data.as_mut_ptr());
            let notes = CMSampleBufferGetSampleAttachmentsArray(b, 0);
            let part = !notes.is_null() && CFArrayGetCount(notes) > 0 && { let v = CFDictionaryGetValue(CFArrayGetValueAtIndex(notes, 0), kCMSampleAttachmentKey_NotSync); !v.is_null() && CFBooleanGetValue(v) != 0 };
            let t = CMSampleBufferGetPresentationTimeStamp(b);
            g.pieces.push(Piece { whole: !part, at: t.value * 1_000_000 / t.scale.max(1) as i64, data });
        }
    }
    unsafe fn head(f: P) -> Vec<u8> {
        unsafe {
            let all = CMFormatDescriptionGetExtension(f, kCMFormatDescriptionExtension_SampleDescriptionExtensionAtoms);
            if all.is_null() { return vec![]; }
            let k = CFStringCreateWithCString(null(), c"avcC".as_ptr(), 0x08000100);
            let d = CFDictionaryGetValue(all, k);
            CFRelease(k);
            if d.is_null() || CFGetTypeID(d) != CFDataGetTypeID() { return vec![]; }
            std::slice::from_raw_parts(CFDataGetBytePtr(d), CFDataGetLength(d) as usize).to_vec()
        }
    }
    impl Writer for Mac {
        fn picture(&mut self, fill: &mut dyn FnMut(&mut [u8], usize), at: i64, whole: bool) -> bool {
            unsafe {
                let mut b = null();
                if CVPixelBufferPoolCreatePixelBuffer(null(), VTCompressionSessionGetPixelBufferPool(self.s), &mut b) != 0 { return false; }
                CVPixelBufferLockBaseAddress(b, 0);
                let row = CVPixelBufferGetBytesPerRow(b);
                fill(std::slice::from_raw_parts_mut(CVPixelBufferGetBaseAddress(b), row * self.high), row);
                CVPixelBufferUnlockBaseAddress(b, 0);
                let how = if whole { pair(kVTEncodeFrameOptionKey_ForceKeyFrame, kCFBooleanTrue) } else { null() };
                self.got.lock().unwrap().given += 1;
                let e = VTCompressionSessionEncodeFrame(self.s, b, Time { value: at, scale: 1_000_000, flags: 1, epoch: 0 }, Time { value: 0, scale: 0, flags: 0, epoch: 0 }, how, null(), std::ptr::null_mut());
                if whole { CFRelease(how); }
                CFRelease(b);
                if e != 0 { let mut g = self.got.lock().unwrap(); g.given -= 1; g.fault = e; }
                e == 0
            }
        }
        fn waits(&self) -> usize { let g = self.got.lock().unwrap(); g.given.saturating_sub(g.back) }
        fn take(&mut self) -> Vec<Piece> { std::mem::take(&mut self.got.lock().unwrap().pieces) }
        fn head(&self) -> Vec<u8> { self.got.lock().unwrap().head.clone() }
        fn end(&mut self) { unsafe { VTCompressionSessionCompleteFrames(self.s, Time { value: 0, scale: 0, flags: 0, epoch: 0 }) }; }
        fn broken(&self) -> bool { let f = self.got.lock().unwrap().fault; if f != 0 { println!("[film] fault {f}"); } f != 0 }
    }
    impl Drop for Mac { fn drop(&mut self) { unsafe { VTCompressionSessionInvalidate(self.s); CFRelease(self.s) } } }

    #[cfg(test)]
    mod tests {
        #[test]
        fn a_second_of_film() {
            let mut w = super::begin(720, 1280, 30, 4_000_000).unwrap();
            for i in 0..30i64 { assert!(w.picture(&mut |d, row| { for (k, b) in d.iter_mut().enumerate() { *b = (k / row + i as usize * 8) as u8; } }, i * 1_000_000 / 30, i == 0)); }
            w.end();
            let all = w.take();
            assert_eq!((all.len(), w.waits(), w.broken()), (30, 0, false));
            assert!(all[0].whole && all.windows(2).all(|p| p[0].at < p[1].at) && all[29].at == 966_666);
            assert_eq!(w.head()[0], 1); // avcC's own version
        }
    }
}
#[cfg(not(target_os = "macos"))]
mod own { pub fn begin(_w: i32, _h: i32, _rate: i32, _bits: i32) -> Option<Box<dyn super::Writer>> { None } }
