/**
 * Saves the picture on the clipboard as a PNG, for the AE Agent panel's Paste button. After Effects scripts
 * can't read images from the clipboard, so this uses the system's own tools: PowerShell on Windows,
 * osascript on macOS. Big pictures are scaled down to MAX_SIDE, about the most the models look at anyway,
 * so a 4K screenshot stays under the panel's size limit.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const MAX_SIDE = 1568;
const NO_IMAGE = 3;

// The output path comes in through the environment, so nothing is quoted into the script.
const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$img = [Windows.Forms.Clipboard]::GetImage()
if (-not $img) {
  # A picture file copied in File Explorer
  $file = [Windows.Forms.Clipboard]::GetFileDropList() | Where-Object { $_ -match '\\.(png|jpe?g|gif|bmp)$' } | Select-Object -First 1
  if ($file) { $img = [Drawing.Image]::FromFile($file) }
}
if (-not $img) { exit ${NO_IMAGE} }
# 1.0, not 1: with an int first, PowerShell picks Min(int, int) and rounds the ratio to 1.
$scale = [Math]::Min(1.0, ${MAX_SIDE} / [Math]::Max($img.Width, $img.Height))
$out = New-Object Drawing.Bitmap $img, ([int][Math]::Max(1, $img.Width * $scale)), ([int][Math]::Max(1, $img.Height * $scale))
$out.Save($env:AE_AGENT_PASTE_FILE, [Drawing.Imaging.ImageFormat]::Png)
`;

/** osascript prints a clipboard PNG as «data PNGf89504E...». */
export function pngFromAppleScript(stdout: string): Buffer | undefined {
  const hex = stdout.match(/«data PNGf([0-9A-Fa-f]+)»/)?.[1];
  return hex ? Buffer.from(hex, 'hex') : undefined;
}

/** Writes the clipboard's picture to `file` as a PNG. Returns false when the clipboard holds no picture. */
export function saveClipboardImage(file: string, platform = process.platform): boolean {
  if (platform === 'win32') {
    const result = spawnSync(
      'powershell.exe',
      // An encoded command can't be broken by quoting.
      ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(WINDOWS_SCRIPT, 'utf16le').toString('base64')],
      { env: { ...process.env, AE_AGENT_PASTE_FILE: file }, windowsHide: true, encoding: 'utf8', timeout: 20000 }
    );
    if (result.status === NO_IMAGE) return false;
    if (result.status !== 0 || !fs.existsSync(file)) {
      throw new Error(`Could not read the clipboard. ${(result.stderr || result.error?.message || '').trim()}`.trim());
    }
    return true;
  }
  if (platform === 'darwin') {
    // osascript fails when the clipboard holds no picture.
    const result = spawnSync('osascript', ['-e', 'the clipboard as «class PNGf»'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 20000 });
    const png = result.status === 0 ? pngFromAppleScript(result.stdout) : undefined;
    if (!png) return false;
    fs.writeFileSync(file, png);
    spawnSync('sips', ['-Z', String(MAX_SIDE), file], { stdio: 'ignore', timeout: 20000 }); // only ever shrinks
    return true;
  }
  throw new Error('Pasting images works on Windows and macOS.');
}
