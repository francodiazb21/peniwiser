// Lanzador de la versión publicada (Peniwiser.exe). Hace lo mismo que Peniwiser.vbs, pero sin necesitar Node instalado:
//   1. arranca runtime\node.exe app\serve.js oculto (serve.js sale solo si ya corre esa misma versión y sustituye a otra),
//   2. espera a que responda http://127.0.0.1:5317/__peniwiser,
//   3. abre Edge en modo app en esa dirección.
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
        bool ventana = true;
        for (int i = 0; i < args.Length; i++)
        {
            int n;
            if (args[i] == "--puerto" && i + 1 < args.Length && int.TryParse(args[i + 1], out n) && n > 1024 && n < 65536) { PUERTO = n.ToString(); URL = "http://127.0.0.1:" + PUERTO; i++; }
            else if (args[i] == "--sin-ventana") ventana = false;
        }
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(dir, @"runtime\node.exe");
        string app = Path.Combine(dir, "app");
        string serve = Path.Combine(app, "serve.js");
        if (!File.Exists(node) || !File.Exists(serve))
        {
            Error("Faltan archivos de Peniwiser (runtime\\node.exe o app\\serve.js).\n\nDescomprime el ZIP completo y abre Peniwiser.exe desde esa carpeta.");
            return 1;
        }
        try
        {
            var psi = new ProcessStartInfo(node, "\"" + serve + "\" " + PUERTO);
            psi.WorkingDirectory = app;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
        }
        catch (Exception e)
        {
            Error("No se pudo arrancar el servidor local de Peniwiser.\n\n" + e.Message);
            return 1;
        }
        // hasta 10 s: la primera vez el antivirus puede revisar node.exe
        bool ok = false;
        for (int i = 0; i < 50 && !ok; i++) { ok = Responde(); if (!ok) Thread.Sleep(200); }
        if (!ok)
        {
            Error("El servidor local de Peniwiser no responde en " + URL + ".\n\nPuede que otro programa esté usando el puerto " + PUERTO + ".");
            return 1;
        }
        if (!ventana) return 0;
        string edge = BuscarEdge();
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
        return 0;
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
