' Ofis sunucusunu pencere acmadan baslatir (Windows acilisinda Baslangic klasorundeki kisayol calistirir).
' Ofis zaten aciksa sunucu kendiliginden kapanir; ikinci kopya olusmaz.
Set fso = CreateObject("Scripting.FileSystemObject")
klasor = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = klasor
sh.Run """C:\Program Files\nodejs\node.exe"" sunucu.mjs", 0, False
