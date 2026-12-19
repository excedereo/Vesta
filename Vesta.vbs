Option Explicit
Dim fso, shell, root, exe, q
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = root
exe = root & "\.runtime\electron.exe"
If Not fso.FileExists(exe) Then exe = root & "\app\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  MsgBox "Electron is missing. Run npm ci and npm run setup in the app folder.", 16, "Vesta"
  WScript.Quit 1
End If
q = Chr(34)
shell.Run q & exe & q & " " & q & root & "\app" & q, 1, False
