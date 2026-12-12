# Run only on a fresh hosted VM, never against a user's installed copy.
$ErrorActionPreference = 'Stop'
trap { Write-Host "::error::Line $($_.InvocationInfo.ScriptLineNumber): $($_.Exception.Message)"; exit 1 }
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'This test installs an app and requires a disposable hosted runner.' }

$nsis = "$env:RUNNER_TEMP\NepaliTools"
$msi = "$env:RUNNER_TEMP\AdminImage"
$package = (Resolve-Path 'dist/Nepali-Tools-x64.msi').Path
$extract = Start-Process msiexec.exe -ArgumentList "/a `"$package`" /qn TARGETDIR=`"$msi`"" -Wait -PassThru
if ($extract.ExitCode -ne 0) { throw "MSI administrative installation failed: $($extract.ExitCode)" }
$setup = Start-Process 'dist/Nepali-Tools-Setup-x64.exe' -ArgumentList "/S /D=$nsis" -Wait -PassThru
if ($setup.ExitCode -ne 0) { throw "NSIS installation failed: $($setup.ExitCode)" }
$exe = "$nsis\nepali-tools.exe"
$other = Get-ChildItem $msi -Recurse -Filter 'nepali-tools.exe'
# Tauri embeds a different 3-byte bundle identifier in each build. Compare
# every other byte, without modifying either executable on disk.
function Get-AppContent($path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  return [Text.Encoding]::Latin1.GetString($bytes).Replace('__TAURI_BUNDLE_TYPE_VAR_NSS', '__TAURI_BUNDLE_TYPE_VAR_MSI')
}
if (![string]::Equals((Get-AppContent $exe), (Get-AppContent $other.FullName), [StringComparison]::Ordinal)) {
  throw 'The installed programs differ beyond their Tauri package identifiers'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestWindow {
    // The single-instance plugin has a second, zero-sized WS_VISIBLE message
    // window. Process.MainWindowHandle may point to it even at tray startup.
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint process);
    static IntPtr OwnedWindow(int process, string cls, string title) {
        var h = IntPtr.Zero;
        while ((h = FindWindowEx(IntPtr.Zero, h, cls, title)) != IntPtr.Zero) {
            GetWindowThreadProcessId(h, out uint owner);
            if (owner == process) return h;
        }
        return IntPtr.Zero;
    }
    public static IntPtr Dashboard(int process) => OwnedWindow(process, "Tauri Window", "Nepali Tools");
    public static IntPtr Tray(int process) => OwnedWindow(process, "tray_icon_app", null);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint message, IntPtr w, IntPtr l);
}
'@
function Wait-ForWindow($description, $condition) {
  $deadline = (Get-Date).AddSeconds(20)
  do {
    $app.Refresh()
    if ($app.HasExited) { throw "App exited during $description (code $($app.ExitCode))" }
    if (& $condition) { return }
    Start-Sleep -Milliseconds 200
  } while ((Get-Date) -lt $deadline)
  $dashboard = [TestWindow]::Dashboard($app.Id)
  throw "Timeout: $description (dashboard=$dashboard, visible=$([TestWindow]::IsWindowVisible($dashboard)), minimized=$([TestWindow]::IsIconic($dashboard)))"
}
function Restore-App($reason) {
  $second = Start-Process $exe -PassThru
  if (!$second.WaitForExit(15000)) { throw 'Second launch failed to hand off to the original process' }
  if ($second.ExitCode -ne 0) { throw "Second launch failed: $($second.ExitCode)" }
  Wait-ForWindow "restore after $reason" {
    [TestWindow]::IsWindowVisible($window) -and ![TestWindow]::IsIconic($window)
  }
}
$app = Start-Process $exe -ArgumentList '--tray' -PassThru
try {
  if (!$app.WaitForInputIdle(20000)) { throw 'Tray startup did not finish' }
  Wait-ForWindow 'create dashboard' { [TestWindow]::Dashboard($app.Id) -ne [IntPtr]::Zero }
  # WebView2 can still be initializing after the hidden window is created.
  # Tauri builds the tray in setup, after the dashboard is ready for hand-off.
  Wait-ForWindow 'initialize tray' { [TestWindow]::Tray($app.Id) -ne [IntPtr]::Zero }
  $window = [TestWindow]::Dashboard($app.Id)
  if ($app.HasExited -or [TestWindow]::IsWindowVisible($window)) { throw 'Sign-in launch did not stay in the tray' }
  Restore-App 'sign-in'
  # Exercise the real title-bar Minimize and Close messages, not the JS shim.
  [void][TestWindow]::PostMessage($window, 0x0112, 0xf020, 0)
  Wait-ForWindow 'minimizing should hide the window' { ![TestWindow]::IsWindowVisible($window) }
  Start-Sleep -Milliseconds 750
  Restore-App 'minimize'
  [void][TestWindow]::PostMessage($window, 0x0010, 0, 0)
  Wait-ForWindow 'closing should hide the window' { ![TestWindow]::IsWindowVisible($window) }
  Restore-App 'close'
  if ($window -ne [TestWindow]::Dashboard($app.Id)) { throw 'The original window was not restored' }
} finally {
  if (!$app.HasExited) { $app.Kill(); $app.WaitForExit() }
}
