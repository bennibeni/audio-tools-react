import {readFile, readdir, stat} from 'node:fs/promises';
import {join} from 'node:path';
import {parse} from 'csv-parse/sync';

const reportFiles = {
  controllo: [
    {name:'audio_report.csv', title:'Controllo audio', path:['reports', 'audio_report.csv'], delimiter:','},
  ],
  modifiche: [
    {name:'rename_log.csv', title:'Rinomina tracce', path:['rename_log.csv'], delimiter:';'},
    {name:'rename_covers_log.csv', title:'Rinomina copertine', path:['rename_covers_log.csv'], delimiter:';'},
    {name:'tag_log.csv', title:'Aggiornamento tag', path:['tag_log.csv'], delimiter:';'},
  ],
};
const jobIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

async function listReports(directory, definitions) {
  const entries = await readdir(directory, {withFileTypes:true}).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const groups = await Promise.all(entries.filter(entry => entry.isDirectory() && jobIdPattern.test(entry.name))
    .map(async entry => {
      const reports = await Promise.all(definitions.map(async definition => {
        const file = join(directory, entry.name, ...definition.path);
        const info = await stat(file).catch(error => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
        return info?.isFile() ? {
          id:entry.name, name:definition.name, title:definition.title, date:info.mtime.toISOString(),
        } : null;
      }));
      return reports.filter(Boolean);
    }));
  return groups.flat().sort((a, b) => b.date.localeCompare(a.date));
}

function relativeAudioPath(file) {
  const normalized = file.replaceAll('\\', '/');
  if (!/^(?:[a-z]:\/|\/)/i.test(normalized)) return normalized;
  const match = /(?:^|\/)public\/audio\/(.+)$/i.exec(normalized);
  return match?.[1] ?? normalized.split('/').at(-1);
}

export async function readReports(directory, path, json) {
  const match = /^\/api\/reports\/(controllo|modifiche)(?:\/([^/]+)\/([^/]+))?$/.exec(path);
  if (!match) return json(404, {error:'Pagina dei report non trovata.'});
  const [, category, id, name] = match;
  const definitions = reportFiles[category];
  try {
    if (!id) return json(200, {reports:await listReports(directory, definitions)});
    const definition = definitions.find(item => item.name === name);
    if (!definition || !jobIdPattern.test(id)) return json(404, {error:'Report non trovato.'});
    const file = join(directory, id, ...definition.path);
    const text = await readFile(file, 'utf8');
    const [columns = [], ...rows] = parse(text, {
      delimiter:definition.delimiter, bom:true, skip_empty_lines:true,
    });
    if (category === 'controllo') {
      for (const row of rows) {
        const originalPath = row[0];
        row[0] = relativeAudioPath(originalPath);
        if (row[3]) row[3] = row[3].replaceAll(originalPath, row[0]);
      }
    }
    return json(200, {columns, rows});
  } catch (error) {
    return error.code === 'ENOENT'
      ? json(404, {error:'Report non trovato.'})
      : json(500, {error:'Impossibile leggere il report.'});
  }
}

