// Lanzador de la versión publicada (Peniwiser.exe). Hace lo mismo que Peniwiser.vbs, pero sin necesitar Node instalado:
//   1. arranca runtime\node.exe app\serve.js oculto (serve.js sale solo si ya corre esa misma versión y sustituye a otra),
//   2. espera a que responda http://127.0.0.1:5317/__peniwiser,
//   3. abre Edge en modo app en esa dirección, en el monitor de la última vez (Ventana.cs).
// El origen 127.0.0.1:5317 no debe cambiar: las notas viven en el IndexedDB de ese origen.
// Lo compila tools/release.js con el csc de .NET Framework 4 que trae Windows (solo sintaxis C# 5).
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Lanzador
{
    // solo para pruebas: Peniwiser.exe --puerto 5398 --sin-ventana (no toca el 5317 ni abre Edge)
    static string PUERTO = "5317", URL = "http://127.0.0.1:5317";

    [STAThread]
    static int Main(string[] args)
    {
        bool ventana = true, servidor = true;
        for (int i = 0; i < args.Length; i++)
        {
            int n;
            if (args[i] == "--puerto" && i + 1 < args.Length && int.TryParse(args[i + 1], out n) && n > 1024 && n < 65536) { PUERTO = n.ToString(); URL = "http://127.0.0.1:" + PUERTO; i++; }
            else if (args[i] == "--sin-ventana") ventana = false;
            else if (args[i] == "--solo-ventana") servidor = false; // Peniwiser.vbs: el servidor ya lo arranca él
            else if (args[i] == "--desinstalar") return Desinstalar(Array.IndexOf(args, "--silencioso") >= 0);
        }
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        if (servidor && !ArrancarServidor(dir)) return 1;
        // hasta 10 s: la primera vez el antivirus puede revisar node.exe
        bool ok = false;
        for (int i = 0; i < 50 && !ok; i++) { ok = Responde(); if (!ok) Thread.Sleep(200); }
        if (!ok)
        {
            Error("El servidor local de Peniwiser no responde en " + URL + ".\n\nPuede que otro programa esté usando el puerto " + PUERTO + ".");
            return 1;
        }
        return AbrirVentana(ventana);
    }

    static bool ArrancarServidor(string dir)
    {
        string node = Path.Combine(dir, @"runtime\node.exe");
        string app = Path.Combine(dir, "app");
        string serve = Path.Combine(app, "serve.js");
        if (!File.Exists(node) || !File.Exists(serve))
        {
            Error("Faltan archivos de Peniwiser (runtime\\node.exe o app\\serve.js).\n\nDescomprime el ZIP completo y abre Peniwiser.exe desde esa carpeta.");
            return false;
        }
        try
        {
            var psi = new ProcessStartInfo(node, "\"" + serve + "\" " + PUERTO);
            psi.WorkingDirectory = app;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
            return true;
        }
        catch (Exception e)
        {
            Error("No se pudo arrancar el servidor local de Peniwiser.\n\n" + e.Message);
            return false;
        }
    }

    static int AbrirVentana(bool ventana)
    {
        if (!ventana) return 0;
        string edge = BuscarEdge();
        Ventana.ActivarDpi(); // coordenadas reales de píxel en todos los monitores
        var antes = edge != null ? Ventana.DeEdge() : null;
        try
        {
            if (edge != null) Process.Start(new ProcessStartInfo(edge, "--app=" + URL) { UseShellExecute = false });
            else Process.Start(URL); // sin Edge: el navegador predeterminado
        }
        catch (Exception e)
        {
            Error("No se pudo abrir la ventana de Peniwiser.\n\n" + e.Message);
            return 1;
        }
        // la ventana se abre en el monitor de la última vez (o en el principal si ya no está) y, mientras siga abierta,
        // este proceso (oculto) va apuntando dónde está
        if (antes != null) try { Ventana.ColocarYSeguir(antes, "127.0.0.1:" + PUERTO); } catch { }
        return 0;
    }

    /// <summary>Lo llama «Aplicaciones instaladas» (lo registra el instalador). Las notas, que viven en Edge, se quedan.</summary>
    static int Desinstalar(bool silencioso)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        if (!silencioso && MessageBox.Show("¿Desinstalar Peniwiser?\n\nTus notas no se borran: siguen guardadas en Edge (y en tu carpeta sincronizada, si elegiste una). " +
            "Si vuelves a instalar Peniwiser, aparecerán de nuevo.", "Peniwiser", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 1;
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(URL + "/__peniwiser/quit");
            req.Method = "POST"; req.Timeout = 1500; req.Proxy = null; req.ContentLength = 0;
            req.Headers.Add("X-Peniwiser", "1");
            using (req.GetResponse()) { }
        }
        catch { }
        foreach (var lnk in new[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Peniwiser.lnk"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Peniwiser.lnk") })
            try { if (File.Exists(lnk) && ApuntaA(lnk, Path.Combine(dir, "Peniwiser.exe"))) File.Delete(lnk); } catch { } // no el de otra copia
        try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Peniwiser", false); } catch { }
        // solo se borra la carpeta si es una instalación (tiene app\ y runtime\); se hace cuando este proceso ya ha salido
        bool soloPeniwiser = Directory.Exists(Path.Combine(dir, "app")) && Directory.Exists(Path.Combine(dir, "runtime"));
        foreach (var e in Directory.GetFileSystemEntries(dir))
        {
            var n = Path.GetFileName(e).ToLowerInvariant();
            if (n != "app" && n != "runtime" && n != "peniwiser.exe" && n != "leeme.txt") soloPeniwiser = false; // nada ajeno
        }
        if (soloPeniwiser)
        {
            var psi = new ProcessStartInfo("cmd.exe", "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + dir + "\"");
            psi.CreateNoWindow = true; psi.UseShellExecute = false; psi.WorkingDirectory = Path.GetTempPath();
            Process.Start(psi);
        }
        if (!silencioso) MessageBox.Show("Peniwiser se ha desinstalado.", "Peniwiser", MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }

    static bool ApuntaA(string lnk, string exe)
    {
        var tipo = Type.GetTypeFromProgID("WScript.Shell");
        object sh = Activator.CreateInstance(tipo);
        object a = tipo.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, sh, new object[] { lnk });
        var destino = a.GetType().InvokeMember("TargetPath", System.Reflection.BindingFlags.GetProperty, null, a, null) as string;
        return string.Equals(destino, exe, StringComparison.OrdinalIgnoreCase);
    }

    static bool Responde()
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(URL + "/__peniwiser");
            req.Timeout = 1000;
            req.Proxy = null;
            using (var res = (HttpWebResponse)req.GetResponse()) return res.StatusCode == HttpStatusCode.OK;
        }
        catch { return false; }
    }

    static string BuscarEdge()
    {
        const string clave = @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe";
        foreach (var raiz in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            try
            {
                using (var k = raiz.OpenSubKey(clave))
                {
                    var p = k == null ? null : k.GetValue(null) as string;
                    if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p;
                }
            }
            catch { }
        }
        foreach (var env in new[] { "ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA" })
        {
            var b = Environment.GetEnvironmentVariable(env);
            if (string.IsNullOrEmpty(b)) continue;
            var p = Path.Combine(b, @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }

    static void Error(string msg)
    {
        MessageBox.Show(msg, "Peniwiser", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }
}
