# Run from the repository root after `npm run native:windows`.
$ErrorActionPreference = 'Stop'
$release = 'src-tauri/target/release'
$exe = @(Get-ChildItem "$release/bundle/nsis" -Filter '*.exe')
$msi = @(Get-ChildItem "$release/bundle/msi" -Filter '*.msi')
if ($exe.Count -ne 1 -or $msi.Count -ne 1) { throw 'Expected one NSIS and one MSI installer' }

# Verify the installer databases and embedded application icon, not only the filenames.
$installer = New-Object -ComObject WindowsInstaller.Installer
$db = $installer.OpenDatabase($msi[0].FullName, 0)
$view = $db.OpenView("SELECT ``Value`` FROM ``Property`` WHERE ``Property``='ProductName'")
$view.Execute()
if ($view.Fetch().StringData(1) -ne 'Nepali Tools') { throw 'Invalid MSI product name' }
$view.Close()
Add-Type -AssemblyName System.Drawing
$app = Get-Item "$release/nepali-tools.exe"
foreach ($binary in @($app, $exe[0])) {
  $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($binary.FullName)
  if (!$icon -or $binary.Length -lt 1MB) { throw "Invalid executable: $binary" }
  $icon.Dispose()
}
New-Item -ItemType Directory -Force dist | Out-Null
Copy-Item $exe[0].FullName 'dist/Nepali-Tools-Setup-x64.exe'
Copy-Item $msi[0].FullName 'dist/Nepali-Tools-x64.msi'
Get-FileHash 'dist/Nepali-Tools-Setup-x64.exe', 'dist/Nepali-Tools-x64.msi'
