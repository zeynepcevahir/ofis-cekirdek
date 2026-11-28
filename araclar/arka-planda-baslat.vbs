' Ofis sunucusunu pencere acmadan baslatir (Windows acilisinda Baslangic klasorundeki kisayol calistirir).
' Ofis zaten aciksa sunucu kendiliginden kapanir; ikinci kopya olusmaz.
Set fso = CreateObject("Scripting.FileSystemObject")
klasor = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
Set sh = CreateObject("WScript.Shell")
nodeYolu = ""
For Each dizin In Split(sh.ExpandEnvironmentStrings("%PATH%"), ";")
    dizin = Replace(Trim(dizin), """", "")
    If Len(dizin) > 0 Then
        aday = fso.BuildPath(dizin, "node.exe")
        If fso.FileExists(aday) Then
            nodeYolu = fso.GetAbsolutePathName(aday)
            Exit For
        End If
    End If
Next
If Len(nodeYolu) = 0 Then
    For Each aday In Array("%ProgramFiles%\nodejs\node.exe", "%LOCALAPPDATA%\Programs\nodejs\node.exe")
        yol = sh.ExpandEnvironmentStrings(aday)
        If fso.FileExists(yol) Then
            nodeYolu = yol
            Exit For
        End If
    Next
End If
If Len(nodeYolu) = 0 Then
    MsgBox "Node.js bulunamad" & ChrW(&H131)
    WScript.Quit 1
End If
sh.CurrentDirectory = klasor
sh.Run """" & nodeYolu & """ sunucu.mjs", 0, False
