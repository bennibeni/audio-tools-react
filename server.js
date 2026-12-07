import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {lstat, mkdir, readdir, realpath, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readReports} from './reports.js';
import {listPhoneMusic} from './phone.js';

const project = fileURLToPath(new URL('.', import.meta.url));
const library = join(project, 'public', 'audio');
const operations = new Map([
  ['check', {script:'check_audio_library.py', reports:['reports/audio_report.csv','reports/bad_files.txt']}],
  ['rename', {script:'rename_mp3_v2.py', reports:['rename_log.csv']}],
  ['covers', {script:'rename_covers.py', reports:['rename_covers_log.csv']}],
  ['tags', {script:'tag_mp3.py', reports:['tag_log.csv']}],
]);

async function validateLibrary(directory) {
  if ((await lstat(directory)).isSymbolicLink()) throw new Error('Rimuovi i collegamenti simbolici da public/audio prima di avviare uno strumento.');
  for (const entry of await readdir(directory, {withFileTypes:true})) {
    const path = join(directory, entry.name);
    const info = await lstat(path);
    if (info.isSymbolicLink() || (info.isFile() && info.nlink > 1)) throw new Error('Collegamento nella libreria: ' + entry.name);
    if (info.isDirectory()) await validateLibrary(path);
  }
}

async function listLibrary(directory, relative = '') {
  const entries = await readdir(directory, {withFileTypes:true});
  entries.sort((a, b) => a.name.localeCompare(b.name, 'it', {numeric:true}));
  const files = entries
    .filter(entry => entry.isFile() && entry.name !== '.gitkeep')
    .map(entry => entry.name);
  const folders = relative || files.length ? [{path:relative, files}] : [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const child = relative ? relative + '/' + entry.name : entry.name;
    folders.push(...await listLibrary(join(directory, entry.name), child));
  }
  return folders;
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error('Richiesta troppo grande.');
  }
  return JSON.parse(raw);
}

export function audioApi() {
  const jobs = new Map();
  let active = false;

  async function handle(req, res, next) {
    const path = req.url?.split('?')[0] ?? '';
    if (!path.startsWith('/api/')) return next();
    const json = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'});
      res.end(JSON.stringify(data));
    };

    if (path.startsWith('/api/reports/') && req.method === 'GET') {
      return readReports(join(project, 'results'), path, json);
    }

    if (path === '/api/phone/music' && req.method === 'GET') {
      try {
        return json(200, await listPhoneMusic());
      } catch (error) {
        return json(503, {error:error.message});
      }
    }

    if (path === '/api/library' && req.method === 'GET') {
      try {
        const canonicalProject = await realpath(project);
        if (await realpath(library) !== join(canonicalProject, 'public', 'audio')) {
          throw new Error('Percorso della libreria non valido.');
        }
        return json(200, {folders:await listLibrary(library)});
      } catch (error) {
        const message = error.code === 'ENOENT' ? 'La cartella public/audio non è disponibile.' : 'Impossibile leggere public/audio.';
        return json(500, {error:message});
      }
    }

    if (path === '/api/jobs' && req.method === 'POST') {
      const origin = req.headers.origin;
      if ((origin && origin !== 'http://' + req.headers.host) ||
          req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(403, {error:'Richiesta non autorizzata.'});
      }
      if (active) return json(409, {error:'Attendi il completamento dell’operazione attiva.'});
      active = true;
      try {
        const {operation, apply, noCover} = await readJson(req);
        const config = operations.get(operation);
        if (!config || typeof apply !== 'boolean' || typeof noCover !== 'boolean' || (operation === 'check' && apply)) {
          throw new Error('Operazione non valida.');
        }
        const canonicalProject = await realpath(project);
        if (await realpath(library) !== join(canonicalProject, 'public', 'audio')) throw new Error('Percorso della libreria non valido.');
        await validateLibrary(library);
        const id = randomUUID();
        const directory = join(project, 'results', id);
        await mkdir(directory, {recursive:true});
        const job = {id, state:'running', output:'', reports:[]};
        const args = [join(project, 'workers', config.script), library];
        if (apply) args.push('--apply');
        if (operation === 'tags' && noCover) args.push('--no-cover');
        const python = process.platform === 'win32' ? 'py' : 'python3';
        const child = spawn(python, [...(python === 'py' ? ['-3'] : []), ...args], {
          cwd:directory, windowsHide:true,
          env:{...process.env, PYTHONUTF8:'1', PYTHONUNBUFFERED:'1'},
          stdio:['ignore','pipe','pipe'],
        });
        const append = (chunk) => { job.output = (job.output + chunk).slice(-20000); };
        child.stdout.setEncoding('utf8').on('data', append);
        child.stderr.setEncoding('utf8').on('data', append);
        child.on('error', error => append('\n' + error.message));
        child.on('close', async code => {
          try {
            for (const [index, report] of config.reports.entries()) {
              const file = join(directory, report);
              const info = await stat(file).catch(() => null);
              if (info?.isFile()) {
                job.reports.push({name:report.split('/').at(-1), index, file, empty:info.size === 0});
              }
            }
            job.state = code === 0 ? 'done' : 'failed';
          } finally {
            active = false;
          }
        });
        jobs.set(id, job);
        return json(202, {id});
      } catch (error) {
        active = false;
        return json(400, {error:error.message});
      }
    }

    const match = path.match(/^\/api\/jobs\/([a-f0-9-]+)(?:\/reports\/(\d+))?$/);
    const job = match && jobs.get(match[1]);
    if (req.method !== 'GET' || !job) return json(404, {error:'Operazione non trovata.'});
    if (match[2] === undefined) {
      return json(200, {...job, reports:job.reports.map(({name,index,empty}) => ({name,empty,url:path + '/reports/' + index}))});
    }
    const report = job.reports.find(({index}) => index === Number(match[2]));
    if (!report) return json(404, {error:'Report non trovato.'});
    const stream = createReadStream(report.file);
    stream.on('error', () => res.destroy());
    res.writeHead(200, {'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment; filename="' + report.name + '"'});
    stream.pipe(res);
  }

  const install = server => {
    server.middlewares.use((req, res, next) => {
      handle(req, res, next).catch(next);
    });
  };
  return {name:'local-audio-api', configureServer:install, configurePreviewServer:install};
}
