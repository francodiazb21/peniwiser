// Instalador de Peniwiser (Peniwiser-Setup-<versión>.exe). Lleva dentro el ZIP de la versión (recurso "peniwiser.zip")
// y lo instala para el usuario actual, sin pedir administrador:
//   %LOCALAPPDATA%\Programs\Peniwiser\  (Peniwiser.exe, app\, runtime\)
//   acceso directo en el menú Inicio (y en el escritorio si se marca)
//   entrada en «Aplicaciones instaladas» (HKCU\...\Uninstall\Peniwiser) que llama a «Peniwiser.exe --desinstalar»
// Las notas no se tocan: viven en Edge, en el origen http://127.0.0.1:5317.
// Lo compila tools/release.js con el csc de .NET Framework 4 que trae Windows (C# 5). VERSION viene de Version.cs.
//
// Para pruebas: Peniwiser-Setup.exe /auto <carpeta>  instala allí sin ventana, con los accesos en <carpeta>\_accesos y
// sin tocar el registro.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

static class Instalador
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    public static readonly string DirPorDefecto = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Peniwiser");
    const string CLAVE = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Peniwiser";

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length >= 2 && args[0] == "/auto")
        {
            try
            {
                string dir = Path.GetFullPath(args[1]);
                string accesos = Path.Combine(dir, "_accesos");
                Directory.CreateDirectory(accesos);
                Instalar(dir, accesos, accesos, false, null);
                return 0;
            }
            catch (Exception e) { Console.Error.WriteLine(e); return 1; }
        }
        try { SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var v = new Ventana();
        if (args.Length >= 2 && args[0] == "/captura") // para revisar el diseño sin mostrarla: guarda la ventana en un PNG
        {
            v.StartPosition = FormStartPosition.Manual; v.Location = new Point(-4000, -4000); v.ShowInTaskbar = false;
            v.Show(); Application.DoEvents();
            using (var bmp = new Bitmap(v.Width, v.Height)) { v.DrawToBitmap(bmp, new Rectangle(0, 0, v.Width, v.Height)); bmp.Save(args[1]); }
            return 0;
        }
        Application.Run(v);
        return 0;
    }

    /// <summary>Copia los archivos, crea los accesos y (si registrar) la entrada de desinstalación.</summary>
    public static void Instalar(string dir, string menu, string escritorio, bool registrar, Action<int> progreso)
    {
        CerrarServidor(dir);
        Directory.CreateDirectory(dir);
        // fuera lo de la versión anterior (no hay datos del usuario en esta carpeta)
        foreach (var sub in new[] { "app", "runtime" })
        {
            string p = Path.Combine(dir, sub);
            for (int i = 0; Directory.Exists(p); i++)
            {
                try { Directory.Delete(p, true); }
                catch { if (i >= 20) throw; Thread.Sleep(250); }
            }
        }
        using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("peniwiser.zip"))
        using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
        {
            int n = 0, total = zip.Entries.Count;
            foreach (var e in zip.Entries)
            {
                n++;
                // el ZIP lleva una carpeta Peniwiser/ arriba: se quita
                string rel = e.FullName.Replace('\\', '/');
                int k = rel.IndexOf('/');
                rel = k >= 0 ? rel.Substring(k + 1) : rel;
                if (rel.Length == 0 || rel.EndsWith("/")) continue;
                string dst = Path.GetFullPath(Path.Combine(dir, rel.Replace('/', '\\')));
                if (!dst.StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(dst));
                for (int i = 0; ; i++)
                {
                    try { e.ExtractToFile(dst, true); break; }
                    catch (IOException) { if (i >= 20) throw; Thread.Sleep(250); } // Peniwiser.exe aún abierto
                }
                if (progreso != null) progreso(n * 100 / total);
            }
        }
        string exe = Path.Combine(dir, "Peniwiser.exe");
        if (menu != null) CrearAcceso(Path.Combine(menu, "Peniwiser.lnk"), exe, dir);
        if (escritorio != null) CrearAcceso(Path.Combine(escritorio, "Peniwiser.lnk"), exe, dir);
        if (registrar)
        {
            long kb = 0;
            foreach (var f in new DirectoryInfo(dir).GetFiles("*", SearchOption.AllDirectories)) kb += f.Length / 1024;
            using (var k = Registry.CurrentUser.CreateSubKey(CLAVE))
            {
                k.SetValue("DisplayName", "Peniwiser");
                k.SetValue("DisplayVersion", Version.VERSION);
                k.SetValue("Publisher", "EU Maker");
                k.SetValue("DisplayIcon", exe);
                k.SetValue("InstallLocation", dir);
                k.SetValue("UninstallString", "\"" + exe + "\" --desinstalar");
                k.SetValue("QuietUninstallString", "\"" + exe + "\" --desinstalar --silencioso");
                k.SetValue("URLInfoAbout", "https://ko-fi.com/eumaker");
                k.SetValue("EstimatedSize", (int)kb, RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }
    }

    /// <summary>Pide al servidor del 5317 que se cierre y espera a que el node.exe de esta carpeta termine.</summary>
    static void CerrarServidor(string dir)
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:5317/__peniwiser/quit");
            req.Method = "POST"; req.Timeout = 1500; req.Proxy = null; req.ContentLength = 0;
            req.Headers.Add("X-Peniwiser", "1");
            using (req.GetResponse()) { }
        }
        catch { }
        string node = Path.Combine(dir, @"runtime\node.exe");
        foreach (var p in Process.GetProcessesByName("node"))
        {
            try
            {
                if (string.Equals(p.MainModule.FileName, node, StringComparison.OrdinalIgnoreCase) && !p.WaitForExit(2000)) p.Kill();
            }
            catch { }
        }
    }

    static void CrearAcceso(string lnk, string exe, string dir)
    {
        var tipo = Type.GetTypeFromProgID("WScript.Shell");
        object sh = Activator.CreateInstance(tipo);
        try
        {
            object a = tipo.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, sh, new object[] { lnk });
            var t = a.GetType();
            t.InvokeMember("TargetPath", BindingFlags.SetProperty, null, a, new object[] { exe });
            t.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, a, new object[] { dir });
            t.InvokeMember("IconLocation", BindingFlags.SetProperty, null, a, new object[] { exe + ",0" });
            t.InvokeMember("Description", BindingFlags.SetProperty, null, a, new object[] { "Pizarra infinita para notas con lápiz" });
            t.InvokeMember("Save", BindingFlags.InvokeMethod, null, a, null);
            Marshal.FinalReleaseComObject(a);
        }
        finally { Marshal.FinalReleaseComObject(sh); }
    }
}

class Ventana : Form
{
    readonly TextBox txtDir = new TextBox();
    readonly CheckBox chkEscritorio = new CheckBox(), chkAbrir = new CheckBox();
    readonly Button btnInstalar = new Button(), btnCancelar = new Button(), btnCambiar = new Button();
    readonly ProgressBar barra = new ProgressBar();
    readonly Label lblEstado = new Label();

    public Ventana()
    {
        Text = "Instalar Peniwiser " + Version.VERSION;
        Font = new Font("Segoe UI", 9f);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96f, 96f);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(520, 300);
        BackColor = Color.White;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

        var titulo = new Label { Text = "Peniwiser " + Version.VERSION, Font = new Font("Segoe UI Semibold", 15f), AutoSize = true, Location = new Point(24, 18) };
        var sub = new Label { Text = "Pizarra infinita para notas con lápiz, con notas de voz y transcripción local.", ForeColor = Color.FromArgb(90, 96, 106), AutoSize = true, Location = new Point(26, 56) };
        var lblDir = new Label { Text = "Carpeta de instalación", AutoSize = true, Location = new Point(26, 96) };
        txtDir.Text = Instalador.DirPorDefecto;
        txtDir.SetBounds(26, 118, 380, 25);
        btnCambiar.Text = "Cambiar…";
        btnCambiar.SetBounds(414, 116, 80, 28);
        btnCambiar.Click += delegate
        {
            using (var d = new FolderBrowserDialog { Description = "Carpeta donde instalar Peniwiser", SelectedPath = txtDir.Text })
                if (d.ShowDialog(this) == DialogResult.OK)
                    txtDir.Text = Path.GetFileName(d.SelectedPath.TrimEnd('\\')).Equals("Peniwiser", StringComparison.OrdinalIgnoreCase) ? d.SelectedPath : Path.Combine(d.SelectedPath, "Peniwiser");
        };
        chkEscritorio.Text = "Crear un acceso directo en el escritorio";
        chkEscritorio.Checked = true; chkEscritorio.AutoSize = true; chkEscritorio.Location = new Point(26, 158);
        chkAbrir.Text = "Abrir Peniwiser al terminar";
        chkAbrir.Checked = true; chkAbrir.AutoSize = true; chkAbrir.Location = new Point(26, 184);
        barra.SetBounds(26, 222, 468, 8); barra.Visible = false;
        lblEstado.SetBounds(26, 236, 468, 20); lblEstado.ForeColor = Color.FromArgb(90, 96, 106);
        lblEstado.Text = "Tus notas no se tocan: se guardan en Edge y siguen ahí al actualizar.";
        btnCancelar.Text = "Cancelar"; btnCancelar.SetBounds(316, 262, 85, 28);
        btnCancelar.Click += delegate { Close(); };
        btnInstalar.Text = "Instalar"; btnInstalar.SetBounds(409, 262, 85, 28);
        btnInstalar.Click += async delegate { await Instalar(); };
        AcceptButton = btnInstalar; CancelButton = btnCancelar;
        Controls.AddRange(new Control[] { titulo, sub, lblDir, txtDir, btnCambiar, chkEscritorio, chkAbrir, barra, lblEstado, btnCancelar, btnInstalar });
        ActiveControl = btnInstalar;
    }

    async Task Instalar()
    {
        string dir;
        try { dir = Path.GetFullPath(txtDir.Text.Trim()); }
        catch { MessageBox.Show(this, "La carpeta no es válida.", "Peniwiser", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
        foreach (Control c in Controls) if (c is Button || c is CheckBox || c is TextBox) c.Enabled = false;
        barra.Visible = true;
        lblEstado.Text = "Instalando…";
        string menu = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        string escritorio = chkEscritorio.Checked ? Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) : null;
        try
        {
            await Task.Run(() => Instalador.Instalar(dir, menu, escritorio, true, p => BeginInvoke((Action)(() => barra.Value = Math.Min(100, p)))));
        }
        catch (Exception e)
        {
            MessageBox.Show(this, "No se pudo instalar Peniwiser.\n\n" + e.Message, "Peniwiser", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        if (chkAbrir.Checked) { try { Process.Start(Path.Combine(dir, "Peniwiser.exe")); } catch { } }
        else MessageBox.Show(this, "Peniwiser está instalado. Lo encontrarás en el menú Inicio.", "Peniwiser", MessageBoxButtons.OK, MessageBoxIcon.Information);
        Close();
    }
}
