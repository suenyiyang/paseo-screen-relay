// Build with the inbox .NET Framework compiler. Interactive user session only.
using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

class Curtain : Form {
    [DllImport("user32.dll")] static extern bool SetWindowDisplayAffinity(IntPtr hwnd, uint affinity);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] static extern bool LockWorkStation();
    [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
    const uint ES_CONTINUOUS = 0x80000000, ES_DISPLAY_REQUIRED = 2, ES_SYSTEM_REQUIRED = 1;
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr h, int index, System.Text.StringBuilder name, uint size, out uint needed);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint key, byte alpha, uint flags);
    [DllImport("ntdll.dll", CharSet=CharSet.Unicode)] static extern int RtlGetVersion(ref OSVersion v);
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct OSVersion {
        public uint size, major, minor, build, platform;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string servicePack;
    }
    static bool OnUserDesktop() {
        IntPtr h = OpenInputDesktop(0, false, 1); // DESKTOP_READOBJECTS
        if (h == IntPtr.Zero) return false;
        try {
            var name = new System.Text.StringBuilder(256); uint needed;
            return GetUserObjectInformation(h, 2, name, 512, out needed) && name.ToString() == "Default";
        } finally { CloseDesktop(h); }
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | 0x80000 | 0x20; return p; } // no activate, tool, layered, click-through
    }
    protected override void WndProc(ref Message msg) {
        if (msg.Msg == 0x312) Environment.Exit(1); // local Ctrl+Alt+Esc
        base.WndProc(ref msg);
    }
    static int LockSession() {
        bool locked = false;
        SessionSwitchEventHandler handler = delegate(object sender, SessionSwitchEventArgs e) {
            if (e.Reason == SessionSwitchReason.SessionLock) Volatile.Write(ref locked, true);
        };
        SystemEvents.SessionSwitch += handler;
        try {
            if (!LockWorkStation()) return 1;
            for (int i=0; i<50; i++) {
                Application.DoEvents(); if (Volatile.Read(ref locked)) return 0; Thread.Sleep(100);
            }
            return 1;
        } finally { SystemEvents.SessionSwitch -= handler; }
    }
    [STAThread] static int Main(string[] args) {
        try {
            if (args.Length == 1 && args[0] == "--lock") return LockSession();
            var version = new OSVersion(); version.size = (uint)Marshal.SizeOf(version);
            if (RtlGetVersion(ref version) != 0 || version.build < 19041 || !SetProcessDpiAwarenessContext(new IntPtr(-4)))
                throw new Exception("Requires Windows 10 2004+ and per-monitor DPI awareness");
            if (args.Length != 2 || !Environment.UserInteractive || !OnUserDesktop()) throw new Exception("Unlock the interactive Windows desktop before connecting");
            var screens = Screen.AllScreens;
            if (screens.Length == 0) throw new Exception("No active monitors");
            var image = args[1] == "" ? null : Image.FromFile(args[1]);
            var preset = Environment.GetEnvironmentVariable("PASEO_CURTAIN_PRESET");
            var forms = screens.Select(s => new Curtain {
                AutoScaleMode = AutoScaleMode.None, FormBorderStyle = FormBorderStyle.None, ShowInTaskbar = false,
                StartPosition = FormStartPosition.Manual, TopMost = true, Bounds = s.Bounds,
                BackColor = preset == "ocean" ? Color.FromArgb(10,46,61) : Color.Black,
                BackgroundImage = image, BackgroundImageLayout = ImageLayout.Zoom
            }).ToArray();
            for (int i=0; i<forms.Length; i++) {
                var f = forms[i];
                if (image == null && preset != "black") f.Paint += delegate(object s, PaintEventArgs e) {
                    TextRenderer.DrawText(e.Graphics, "Paseo - Remote session", SystemFonts.CaptionFont, f.ClientRectangle, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
                };
                f.Show(); f.Bounds = screens[i].Bounds; f.Refresh();
                if (!IsWindowVisible(f.Handle) || f.Bounds != screens[i].Bounds || !SetLayeredWindowAttributes(f.Handle,0,255,2) || !SetWindowDisplayAffinity(f.Handle,0x11))
                    throw new Exception("Cannot cover monitor and exclude curtain from capture");
            }
            if (!RegisterHotKey(forms[0].Handle, 1, 3, 27)) throw new Exception("Local curtain exit shortcut unavailable");
            SystemEvents.DisplaySettingsChanged += delegate { Environment.Exit(1); };
            SystemEvents.SessionSwitch += delegate { Environment.Exit(1); };
            var timer = new System.Windows.Forms.Timer { Interval = 250 };
            timer.Tick += delegate { if (!OnUserDesktop() || forms.Any(f => !f.Visible || f.WindowState != FormWindowState.Normal)) Environment.Exit(1); }; timer.Start();
            new Thread(() => { while (Console.In.Read() != -1) {} Environment.Exit(0); }) { IsBackground = true }.Start();
            // Wake an idle panel only after covering all monitors. The request is
            // owned by this UI thread; Windows releases it even on helper exit.
            if (SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED) == 0)
                throw new Exception("Cannot request display wake for the private session");
            try { Console.Write("READY\n"); Console.Out.Flush(); Application.Run(); return 0; }
            finally { SetThreadExecutionState(ES_CONTINUOUS); }
        } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
