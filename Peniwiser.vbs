' Abre Peniwiser: arranca el servidor local (oculto) y abre una ventana de Edge en modo app.
' La ventana la abre el lanzador (tools\lanzador, compilado aquí en bin\ la primera vez o si cambia), que la pone en el
' monitor de la última vez, o en el principal si ese ya no está. Si no se puede compilar, se abre Edge como antes.
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "node """ & dir & "\serve.js""", 0, False

src = dir & "\tools\lanzador"
exe = src & "\bin\Peniwiser.exe"
csc = sh.ExpandEnvironmentStrings("%SystemRoot%") & "\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
compilar = Not fso.FileExists(exe)
If Not compilar Then
  t = fso.GetFile(exe).DateLastModified
  compilar = fso.GetFile(src & "\Peniwiser.cs").DateLastModified > t Or fso.GetFile(src & "\Ventana.cs").DateLastModified > t
End If
If compilar And fso.FileExists(csc) Then
  If Not fso.FolderExists(src & "\bin") Then fso.CreateFolder src & "\bin"
  sh.Run """" & csc & """ /nologo /target:winexe /codepage:65001 /out:""" & exe & """ /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll """ & src & "\Peniwiser.cs"" """ & src & "\Ventana.cs""", 0, True
End If

If fso.FileExists(exe) Then
  sh.Run """" & exe & """ --solo-ventana", 0, False
Else
  WScript.Sleep 500
  sh.Run "cmd /c start """" msedge --app=http://127.0.0.1:5317", 0, False
End If
