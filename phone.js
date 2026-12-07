import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const execute = promisify(execFile);
const messages = {
  PHONE_NOT_FOUND:'REDMI non collegato. Collega il telefono via USB, sbloccalo e abilita Trasferimento file.',
  STORAGE_NOT_FOUND:'Memoria interna non accessibile. Sblocca il telefono e abilita Trasferimento file USB.',
  MUSIC_NOT_FOUND:'La cartella Music non è disponibile nella memoria interna del REDMI.',
  READ_FAILED:'Impossibile leggere il telefono. Verifica il collegamento USB e sblocca il REDMI.',
};
let pending;

export function listPhoneMusic() {
  if (process.platform !== 'win32') return Promise.reject(new Error('La lettura del telefono richiede Windows.'));
  // Share concurrent reads without caching the device state between refreshes.
  if (!pending) pending = readPhone().finally(() => {pending = undefined;});
  return pending;
}

async function readPhone() {
  let result;
  try {
    const {stdout} = await execute('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass',
      '-File', fileURLToPath(new URL('./workers/list_phone_music.ps1', import.meta.url)),
    ], {windowsHide:true, timeout:12000, maxBuffer:4 * 1024 * 1024, encoding:'utf8'});
    result = JSON.parse(stdout.replace(/^\uFEFF/, '').trim());
  } catch {
    throw new Error('Il telefono non risponde. Sblocca il REDMI, verifica il collegamento USB e riprova.');
  }
  if (result.error) throw new Error(messages[result.error] ?? messages.READ_FAILED);
  if (!Array.isArray(result.folders) || result.folders.some(name => typeof name !== 'string')) {
    throw new Error(messages.READ_FAILED);
  }
  return {folders:result.folders.sort((a, b) => a.localeCompare(b, 'it', {numeric:true})), updatedAt:new Date().toISOString()};
}
