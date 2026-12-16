// Windows Script Host uses JScript here. Keep this file compatible with ES3.
// Use a GUI host at sign-in so Node can start without a console window.
var shell = new ActiveXObject("WScript.Shell");
var files = new ActiveXObject("Scripting.FileSystemObject");
var script = WScript.ScriptFullName;
var root = files.GetParentFolderName(files.GetParentFolderName(script));
var args = WScript.Arguments;
var node = args.Item(0);
var label = "MailDates local Outlook service";

function fail(message) {
  WScript.Echo(message);
  WScript.Quit(1);
}

if (
  files.GetFileName(node).toLowerCase() !== "node.exe" ||
  files.GetAbsolutePathName(node) !== node ||
  /["%]/.test(node)
) {
  fail("MailDates needs an absolute path to node.exe.");
}

if (args.length === 1) {
  shell.CurrentDirectory = root;
  shell.Run('"' + node + '" src\\server.ts --background', 0, false);
  WScript.Quit(0);
}

var action = args.Item(1);
// The tests supply a temporary directory instead of the Windows Startup folder.
var folder = args.length === 3 ? args.Item(2) : shell.SpecialFolders("Startup");
if (!folder || !files.FolderExists(folder)) {
  fail("The Windows Startup folder is unavailable.");
}
var path = files.BuildPath(folder, "MailDates.lnk");
var link = shell.CreateShortcut(path);
if (
  files.FileExists(path) &&
  (link.Description !== label ||
    link.WorkingDirectory.toLowerCase() !== root.toLowerCase())
) {
  fail("Another MailDates.lnk exists in Startup. Check its location first.");
}

if (action === "remove") {
  if (files.FileExists(path)) files.DeleteFile(path);
} else if (action === "install") {
  var systemDir = files.GetSpecialFolder(1).Path;
  link.TargetPath = files.BuildPath(systemDir, "wscript.exe");
  link.Arguments = '//B //Nologo "' + script + '" "' + node + '"';
  link.WorkingDirectory = root;
  link.Description = label;
  link.Save();
} else {
  fail("Unknown sign-in action.");
}
