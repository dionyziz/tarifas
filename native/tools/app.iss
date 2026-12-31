; The installer: tools/app.ps1 calls Inno Setup's ISCC with it. For one person, so that Windows asks for no administrator.
; Not only a zip: the Explorer takes minutes to unpack this many files, and marks each of them as coming from the net.
[Setup]
AppId={{6C0F2D0E-1D0B-4C2B-9C0A-7A1F5C0B7E51}
AppName=Ταρίφας
AppVersion={#Version}
VersionInfoVersion={#Version}.{#Build}
DefaultDirName={localappdata}\Programs\Tarifas
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
AppMutex=cab.tarifas.desktop
UninstallDisplayIcon={app}\Tarifas.exe
SetupIconFile={#Icon}
OutputDir={#To}
OutputBaseFilename=Tarifas-setup
; sound, pictures and maps are small already
Compression=lzma2/fast
SolidCompression=no

[Languages]
Name: el; MessagesFile: "{#Greek}"

[Files]
Source: "{#App}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

; what the last version had and this one has not
[InstallDelete]
Type: filesandordirs; Name: "{app}\out"
Type: filesandordirs; Name: "{app}\game"

[Icons]
Name: "{autoprograms}\Ταρίφας"; Filename: "{app}\Tarifas.exe"
Name: "{autodesktop}\Ταρίφας"; Filename: "{app}\Tarifas.exe"

[Run]
Filename: "{app}\Tarifas.exe"; Description: "Ξεκινήστε τον Ταρίφα"; Flags: nowait postinstall
