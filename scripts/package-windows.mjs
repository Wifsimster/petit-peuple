// Builds a Windows package of the game on any machine: the built game, the
// little server, and the official Node runtime for Windows, so that nothing
// has to be installed first. Run with `pnpm package:win`.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { makeExe } from './make-exe.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const arch = process.argv[2] === 'arm64' ? 'arm64' : 'x64';
const version = process.version; // the runtime the game was tested with
// The game's own version, given by the release pipeline. Without it the package never updates itself.
const release = /^\d+\.\d+\.\d+$/.test(process.argv[3] ?? '') ? process.argv[3] : null;
const name = `PetitPeuple-win-${arch}`;
const out = join(root, 'release', name);
const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

execFileSync('pnpm', ['build'], {
  cwd: root,
  stdio: 'inherit',
  env: release ? { ...process.env, APP_VERSION: release } : process.env,
});

// The runtime comes from nodejs.org and is checked against the published checksum.
const base = `https://nodejs.org/dist/${version}`;
const sums = await (await fetch(`${base}/SHASUMS256.txt`)).text();
const wanted = sums.split('\n').find((l) => l.endsWith(`  win-${arch}/node.exe`))?.split(' ')[0];
if (!wanted) throw new Error(`No published checksum for Node ${version} win-${arch}`);
const node = Buffer.from(await (await fetch(`${base}/win-${arch}/node.exe`)).arrayBuffer());
const got = createHash('sha256').update(node).digest('hex');
if (got !== wanted) throw new Error(`node.exe checksum mismatch: ${got} instead of ${wanted}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'src', 'llm'), { recursive: true });
writeFileSync(join(out, 'node.exe'), node);
cpSync(join(root, 'dist'), join(out, 'dist'), { recursive: true });
cpSync(join(root, 'server'), join(out, 'server'), { recursive: true });
cpSync(join(root, 'src', 'llm', 'providers.ts'), join(out, 'src', 'llm', 'providers.ts'));

if (release) writeFileSync(join(out, 'version.json'), `${JSON.stringify({ version: release, arch })}\n`);

// A fixed port keeps the same browser storage, hence the saved village, from one launch to the next.
writeFileSync(
  join(out, 'Petit Peuple.cmd'),
  crlf(`@echo off
chcp 65001 >nul
title Petit Peuple
cd /d "%~dp0"
echo.
echo   Petit Peuple - laissez cette fenetre ouverte pendant que vous jouez.
echo   Fermez-la pour arreter le jeu.
echo.
"%~dp0node.exe" --disable-warning=ExperimentalWarning "%~dp0server\\standalone.ts"
if errorlevel 1 pause
`),
);

writeFileSync(
  join(out, 'Installer.cmd'),
  crlf(`@echo off
chcp 65001 >nul
title Installation de Petit Peuple
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer.ps1"
pause
`),
);

// No administrator rights: the game goes into the user's own programs folder.
writeFileSync(
  join(out, 'installer.ps1'),
  crlf(`$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$target = Join-Path $env:LOCALAPPDATA 'Programs\\PetitPeuple'
Write-Host "Installation de Petit Peuple dans $target"
if (Test-Path $target) { Remove-Item -Recurse -Force $target }
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -Recurse -Force (Join-Path $source '*') $target
# Files taken out of a downloaded archive are flagged by Windows: clear the flag on our own copies.
Get-ChildItem -Recurse $target | Unblock-File
$shell = New-Object -ComObject WScript.Shell
$links = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Petit Peuple.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'Petit Peuple.lnk')
)
foreach ($path in $links) {
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = Join-Path $target 'Petit Peuple.cmd'
  $link.WorkingDirectory = $target
  $link.Description = 'Petit Peuple'
  $link.IconLocation = (Join-Path $target 'dist\\favicon.ico')
  $link.WindowStyle = 7
  $link.Save()
}
Write-Host ''
Write-Host 'Petit Peuple est installe. Lancez-le depuis le Bureau ou le menu Demarrer.'
Write-Host "Pour le desinstaller : $target\\Desinstaller.cmd"
`),
);

writeFileSync(
  join(out, 'Desinstaller.cmd'),
  crlf(`@echo off
chcp 65001 >nul
echo Desinstallation de Petit Peuple...
del "%USERPROFILE%\\Desktop\\Petit Peuple.lnk" 2>nul
del "%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Petit Peuple.lnk" 2>nul
cd /d "%TEMP%"
start "" /b cmd /c "timeout /t 1 >nul & rmdir /s /q "%LOCALAPPDATA%\\Programs\\PetitPeuple""
echo Termine. Le village enregistre dans votre navigateur n'est pas efface.
`),
);

writeFileSync(
  join(out, 'LISEZMOI.txt'),
  crlf(`PETIT PEUPLE
============

Installer : double-cliquez sur "Installer.cmd". Le jeu est copie dans votre
dossier personnel (aucun droit administrateur) et un raccourci "Petit Peuple"
apparait sur le Bureau et dans le menu Demarrer.

Jouer sans installer : double-cliquez sur "Petit Peuple.cmd".

Le jeu s'ouvre dans votre navigateur (http://localhost:4173/). Une fenetre
noire reste ouverte pendant la partie : c'est le petit serveur du jeu, qui
n'ecoute que sur cet ordinateur. Fermez-la pour arreter.

Au premier lancement, Windows peut afficher un avertissement (editeur
inconnu) : le paquet n'est pas signe. Choisissez "Informations
complementaires" puis "Executer quand meme".

L'esprit de votre peuple : le jeu detecte tout seul un abonnement deja
connecte sur cet ordinateur par son outil en ligne de commande (Claude Code,
Codex, GitHub Copilot CLI) ou un serveur local (Ollama, LM Studio...).
Sans rien de tout cela, le jeu fonctionne "a l'instinct".

Mises a jour : a chaque lancement, le jeu regarde sur GitHub si une version
plus recente existe, la telecharge, l'installe et se relance. La version
installee par le MSI demande alors les droits administrateur.

Vos parties sont enregistrees sur cet ordinateur, dans
%APPDATA%\\PetitPeuple\\saves : la partie en cours toutes les quelques
secondes, trois sauvegardes automatiques tournantes, et celles que vous posez
vous-meme (bouton disquette, ou Ctrl+S). Elles survivent a un changement de
navigateur, a une mise a jour et a une reinstallation.
`),
);

// A plain zip, written here so that packaging needs no tool beyond Node.
function files(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const parts = [];
const central = [];
let offset = 0;
for (const path of files(out)) {
  const data = readFileSync(path);
  const packed = deflateRawSync(data, { level: 9 });
  const file = Buffer.from(`${name}/${relative(out, path).split('\\').join('/')}`, 'utf8');
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0);
  head.writeUInt16LE(20, 4);
  head.writeUInt16LE(0x0800, 6); // names are UTF-8
  head.writeUInt16LE(8, 8);
  head.writeUInt32LE(0x00210000, 10); // a fixed date keeps the archive reproducible
  head.writeUInt32LE(crc32(data), 14);
  head.writeUInt32LE(packed.length, 18);
  head.writeUInt32LE(data.length, 22);
  head.writeUInt16LE(file.length, 26);
  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  head.copy(entry, 6, 4, 30);
  entry.writeUInt32LE(offset, 42);
  parts.push(head, file, packed);
  central.push(entry, file);
  offset += head.length + file.length + packed.length;
}
const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(central.length / 2, 8);
end.writeUInt16LE(central.length / 2, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
const zip = join(root, 'release', `${name}.zip`);
writeFileSync(zip, Buffer.concat([...parts, directory, end]));
console.log(`${zip} (${(statSync(zip).size / 1e6).toFixed(1)} Mo), Node ${version} win-${arch}`);

// The same game as a single file to double-click: nothing to unzip, nothing to install.
const exe = await makeExe({ node: join(out, 'node.exe'), out: join(root, 'release', `PetitPeuple-${arch}.exe`), version: release, arch, windows: true });
console.log(`${exe} (${(statSync(exe).size / 1e6).toFixed(1)} Mo)`);
