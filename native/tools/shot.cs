// A picture of the whole screen into a file, as screencapture does on a Mac. Built by what every Windows has: csc.exe /out:shot.exe shot.cs
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
static class S { [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
 static void Main(string[] a) { SetProcessDpiAwarenessContext(new IntPtr(-4)); var r = Screen.PrimaryScreen.Bounds; using (var b = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.Location, Point.Empty, r.Size); b.Save(a[a.Length - 1], a[a.Length-1].EndsWith("jpg") ? System.Drawing.Imaging.ImageFormat.Jpeg : System.Drawing.Imaging.ImageFormat.Png); } } }
