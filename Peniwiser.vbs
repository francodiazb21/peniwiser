' Abre Peniwiser: arranca el servidor local (oculto) y abre una ventana de Edge en modo app.
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "node """ & dir & "\serve.js""", 0, False
WScript.Sleep 500
sh.Run "cmd /c start """" msedge --app=http://127.0.0.1:5317", 0, False
