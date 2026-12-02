// Parte del lanzador (Peniwiser.exe): recuerda en qué monitor estaba la ventana de Peniwiser y la abre ahí;
// si ese monitor ya no está, en el principal. Solo sintaxis C# 5 (csc de .NET Framework 4).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

/// <summary>
/// Lo guardado está en %LOCALAPPDATA%\Peniwiser\ventana.txt (lo comparten Peniwiser.exe y Peniwiser.vbs).
/// Edge abre la ventana donde quiere; en cuanto aparece se mueve, y luego se sigue cada medio segundo hasta que se cierra.
/// </summary>
static class Ventana
{
    static readonly string ARCHIVO = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Peniwiser\ventana.txt");

    public static void ActivarDpi()
    {
        try { if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return; } catch { } // por monitor v2 (Windows 10 1703+)
        try { SetProcessDPIAware(); } catch { }
    }

    /// <summary>Ventanas de Edge abiertas ahora, para reconocer después la nueva.</summary>
    public static HashSet<IntPtr> DeEdge()
    {
        var r = new HashSet<IntPtr>();
        EnumWindows(delegate (IntPtr h, IntPtr p) { if (EsDeEdge(h)) r.Add(h); return true; }, IntPtr.Zero);
        return r;
    }

    public static void ColocarYSeguir(HashSet<IntPtr> antes, string direccion)
    {
        IntPtr hwnd = IntPtr.Zero;
        for (int i = 0; i < 150 && hwnd == IntPtr.Zero; i++) // hasta 15 s
        {
            EnumWindows(delegate (IntPtr h, IntPtr p)
            {
                if (antes.Contains(h) || !IsWindowVisible(h) || !EsDeEdge(h)) return true;
                string t = Titulo(h);
                if (t.IndexOf("Peniwiser", StringComparison.OrdinalIgnoreCase) >= 0 || t.IndexOf(direccion, StringComparison.OrdinalIgnoreCase) >= 0) { hwnd = h; return false; }
                return true;
            }, IntPtr.Zero);
            if (hwnd == IntPtr.Zero) Thread.Sleep(100);
        }
        if (hwnd == IntPtr.Zero) return;
        Colocar(hwnd);
        Seguir(hwnd);
    }

    static void Colocar(IntPtr hwnd)
    {
        Dictionary<string, string> g = Leer();
        if (g == null) return; // primera vez: donde la ponga Edge
        Rectangle monViejo, normal;
        if (!Rect(g, "monitor", out monViejo) || !Rect(g, "normal", out normal)) return;
        string disp; g.TryGetValue("dispositivo", out disp);
        bool max = g.ContainsKey("maximizada") && g["maximizada"] == "1";

        // el mismo monitor (por nombre; si Windows lo renumeró, por posición y tamaño); si no está, el principal
        Screen destino = null;
        foreach (var s in Screen.AllScreens) if (s.DeviceName == disp) destino = s;
        if (destino == null) foreach (var s in Screen.AllScreens) if (s.Bounds == monViejo) destino = s;
        if (destino == null) destino = Screen.PrimaryScreen;

        // misma posición dentro del monitor, sin salirse de su área de trabajo
        Rectangle area = destino.WorkingArea;
        int w = Math.Min(normal.Width, area.Width), h = Math.Min(normal.Height, area.Height);
        int x = destino.Bounds.X + (normal.X - monViejo.X), y = destino.Bounds.Y + (normal.Y - monViejo.Y);
        x = Math.Max(area.Left, Math.Min(x, area.Right - w));
        y = Math.Max(area.Top, Math.Min(y, area.Bottom - h));

        // dos pasadas: al cruzar a un monitor con otra escala, Edge reajusta el tamaño en la primera
        for (int i = 0; i < 2; i++)
        {
            ShowWindow(hwnd, SW_RESTORE);
            SetWindowPos(hwnd, IntPtr.Zero, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
            Thread.Sleep(150);
        }
        if (max) ShowWindow(hwnd, SW_MAXIMIZE);
        SetForegroundWindow(hwnd);
    }

    static void Seguir(IntPtr hwnd)
    {
        string ultimo = null;
        while (IsWindow(hwnd))
        {
            string txt = Estado(hwnd);
            if (txt != null && txt != ultimo)
            {
                try { Directory.CreateDirectory(Path.GetDirectoryName(ARCHIVO)); File.WriteAllText(ARCHIVO, txt); ultimo = txt; } catch { }
            }
            Thread.Sleep(500);
        }
    }

    /// <summary>Monitor, rectángulo normal (en coordenadas de pantalla) y si está maximizada; null si está minimizada.</summary>
    static string Estado(IntPtr hwnd)
    {
        var wp = new WINDOWPLACEMENT(); wp.length = Marshal.SizeOf(wp);
        if (!GetWindowPlacement(hwnd, ref wp) || wp.showCmd == SW_SHOWMINIMIZED) return null;
        var mi = new MONITORINFOEX(); mi.cbSize = Marshal.SizeOf(mi);
        if (!GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref mi)) return null;
        bool max = wp.showCmd == SW_SHOWMAXIMIZED;
        RECT r;
        if (!max && GetWindowRect(hwnd, out r)) normalVisto = r; // en píxeles reales; rcNormalPosition sale escalado entre monitores con distinta escala
        RECT n;
        if (normalVisto.HasValue) n = normalVisto.Value;
        else
        {
            // abierta ya maximizada: rcNormalPosition, que va en coordenadas del área de trabajo del principal
            Rectangle p = Screen.PrimaryScreen.WorkingArea, pb = Screen.PrimaryScreen.Bounds;
            n = wp.rcNormalPosition;
            n.Left += p.X - pb.X; n.Right += p.X - pb.X; n.Top += p.Y - pb.Y; n.Bottom += p.Y - pb.Y;
        }
        RECT m = mi.rcMonitor;
        return "dispositivo=" + mi.szDevice + "\r\n" +
            "monitor=" + m.Left + "," + m.Top + "," + (m.Right - m.Left) + "," + (m.Bottom - m.Top) + "\r\n" +
            "normal=" + n.Left + "," + n.Top + "," + (n.Right - n.Left) + "," + (n.Bottom - n.Top) + "\r\n" +
            "maximizada=" + (max ? "1" : "0") + "\r\n";
    }
    static RECT? normalVisto;

    static Dictionary<string, string> Leer()
    {
        try
        {
            if (!File.Exists(ARCHIVO)) return null;
            var d = new Dictionary<string, string>();
            foreach (var l in File.ReadAllLines(ARCHIVO))
            {
                int i = l.IndexOf('=');
                if (i > 0) d[l.Substring(0, i).Trim()] = l.Substring(i + 1).Trim();
            }
            return d;
        }
        catch { return null; }
    }

    static bool Rect(Dictionary<string, string> g, string clave, out Rectangle r)
    {
        r = Rectangle.Empty;
        string v;
        if (!g.TryGetValue(clave, out v)) return false;
        var p = v.Split(',');
        int x, y, w, h;
        if (p.Length != 4 || !int.TryParse(p[0], out x) || !int.TryParse(p[1], out y) || !int.TryParse(p[2], out w) || !int.TryParse(p[3], out h) || w < 50 || h < 50) return false;
        r = new Rectangle(x, y, w, h);
        return true;
    }

    static bool EsDeEdge(IntPtr h)
    {
        var c = new StringBuilder(64);
        GetClassName(h, c, c.Capacity);
        if (c.ToString() != "Chrome_WidgetWin_1" || GetWindow(h, GW_OWNER) != IntPtr.Zero) return false;
        uint pid; GetWindowThreadProcessId(h, out pid);
        try { using (var pr = Process.GetProcessById((int)pid)) return pr.ProcessName.Equals("msedge", StringComparison.OrdinalIgnoreCase); }
        catch { return false; }
    }

    static string Titulo(IntPtr h)
    {
        var t = new StringBuilder(256);
        GetWindowText(h, t, t.Capacity);
        return t.ToString();
    }

    const int SW_SHOWMINIMIZED = 2, SW_SHOWMAXIMIZED = 3, SW_MAXIMIZE = 3, SW_RESTORE = 9;
    const uint SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, MONITOR_DEFAULTTONEAREST = 2, GW_OWNER = 4;

    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    struct WINDOWPLACEMENT { public int length, flags, showCmd; public POINT ptMinPosition, ptMaxPosition; public RECT rcNormalPosition; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct MONITORINFOEX { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice; }

    delegate bool EnumProc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT wp);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFOEX mi);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
}
