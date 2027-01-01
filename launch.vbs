Set shell = CreateObject("WScript.Shell")
Set env = shell.Environment("PROCESS")
env("NODE_ENV") = "production"
On Error Resume Next
env.Remove("ELECTRON_RUN_AS_NODE")
On Error GoTo 0
shell.CurrentDirectory = "C:\Users\justi\.gemini\antigravity\scratch\lyrics-showcase"
shell.Run """C:\Users\justi\.gemini\antigravity\scratch\lyrics-showcase\node_modules\electron\dist\electron.exe"" .", 0, False
