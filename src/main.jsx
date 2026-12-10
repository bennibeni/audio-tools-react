import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {Reports, reportLink} from './Reports.jsx';
import {request} from './request.js';
import {PhoneMusic} from './PhoneMusic.jsx';

const tools = [
  {id:'check', title:'Controlla i file audio', description:'Analizza la libreria con FFmpeg e verifica anche i file FLAC con il test nativo. Scarica il report completo e l’elenco dei file con errori.'},
  {id:'rename', title:'Rinomina le tracce MP3 e FLAC', description:'Uniforma i nomi di MP3 e FLAC in «NN - Titolo» mantenendo il numero di traccia già presente, segnala tracce mancanti e file senza numero, ripulisce i titoli e applica le correzioni specifiche della v2. Ogni file mantiene la propria estensione.'},
  {id:'covers', title:'Rinomina le copertine', description:'Aggiunge il prefisso (cover) ai file che lo script non riconosce come audio.'},
  {id:'tags', title:'Aggiorna i tag ID3', description:'Ricava i dati da cartelle Artista - Album e file MP3 con numero di traccia iniziale. Il numero iniziale e l’anno della cartella sono facoltativi. Imposta il genere Jazz-Rock / Fusion e rimuove compositore, commento e numero disco.'},
];

function Library({refreshToken, busy}) {
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    request('/api/library')
      .then(data => {if (!cancelled) setFolders(data.folders);})
      .catch(problem => {if (!cancelled) setError(problem.message);})
      .finally(() => {if (!cancelled) setLoading(false);});
    return () => {cancelled = true;};
  }, [refreshToken, revision]);

  return <section className="library" aria-labelledby="library-title">
    <div className="library-heading">
      <h2 id="library-title">Libreria audio</h2>
      <button disabled={busy || loading} onClick={() => setRevision(value => value + 1)}>Aggiorna elenco</button>
    </div>
    <div className="table-scroll">
      <table aria-labelledby="library-title" aria-busy={loading}>
        <thead><tr><th scope="col">Cartella</th><th scope="col">File</th></tr></thead>
        <tbody>
          {loading || error || folders.length === 0
            ? <tr><td colSpan="2" role={error ? 'alert' : 'status'}>{error || (loading
              ? 'Caricamento della libreria…'
              : 'La cartella public/audio è vuota. Copia gli album al suo interno e premi Aggiorna elenco.')}</td></tr>
            : folders.map(folder => <tr key={folder.path}>
              <th scope="row">{folder.path || 'public/audio'}</th>
              <td>{folder.files.length
                ? <ul>{folder.files.map(file => <li key={file}>{file}</li>)}</ul>
                : 'Cartella vuota'}</td>
            </tr>)}
        </tbody>
      </table>
    </div>
  </section>;
}

function App() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const route = /^#\/report\/(controllo|modifiche)(?:\/([^/]+)\/([^/]+))?$/.exec(hash);
  const [operation, setOperation] = useState('check');
  const [includeCover, setIncludeCover] = useState(true);
  const [job, setJob] = useState(null);
  const [mode, setMode] = useState('');
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const selected = tools.find(tool => tool.id === operation);
  const canApply = mode === 'preview' && job?.state === 'done' && !busy;
  const jobId = job?.id;

  useEffect(() => {
    if (!busy || !jobId) return;
    let ignore = false;
    let timer;
    const controller = new AbortController();
    async function poll() {
      try {
        const update = await request('/api/jobs/' + jobId, {signal:controller.signal});
        if (ignore) return;
        setJob(update);
        setError('');
        if (update.state === 'running') timer = setTimeout(poll, 750);
        else {
          setBusy(false);
          if (mode === 'apply') setLibraryVersion(value => value + 1);
        }
      } catch (problem) {
        if (ignore) return;
        if (problem.status >= 400 && problem.status < 500) {
          setBusy(false);
          setJob(previous => ({...previous, state:'failed'}));
          setError(problem.status === 404
            ? 'Il server non trova più questa operazione: potrebbe essere stato riavviato. Controlla la libreria e i report prima di avviare una nuova operazione.'
            : problem.message);
          setLibraryVersion(value => value + 1);
          return;
        }
        setError('Connessione al server interrotta. Nuovo tentativo in corso.');
        timer = setTimeout(poll, 2000);
      }
    }
    poll();
    return () => { ignore = true; clearTimeout(timer); controller.abort(); };
  }, [busy, jobId, mode]);

  async function run(apply = false) {
    setBusy(true);
    setError('');
    setConfirm(false);
    setJob(null);
    setMode(apply ? 'apply' : operation === 'check' ? 'check' : 'preview');
    try {
      const data = await request('/api/jobs', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({operation, apply, noCover:!includeCover}),
      });
      setJob({id:data.id, state:'running', output:'', reports:[]});
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  function resetResult() {
    setJob(null);
    setMode('');
    setError('');
    setConfirm(false);
  }

  if (route) return <Reports key={route[1]} category={route[1]} id={route[2]} name={route[3]} request={request}/>;
  if (hash === '#/telefono') return <PhoneMusic/>;

  return <main>
    <header>
      <h1>Strumenti audio</h1>
      <p>Controlla la libreria e organizza tracce, copertine e metadati.</p>
      <p>Inserisci gli album in <code>public/audio</code>, una sottocartella per album.</p>
      <nav className="report-nav" aria-label="Report">
        <a href="#/telefono" target="_blank" rel="noopener noreferrer">Cartelle Music del REDMI</a>
        <a href={reportLink('controllo')}>Report del controllo audio</a>
        <a href={reportLink('modifiche')}>Report di rinomine e tag</a>
      </nav>
    </header>
    <Library refreshToken={libraryVersion} busy={busy}/>
    <div className="layout">
      <nav aria-label="Strumenti">
        {tools.map(tool => <button key={tool.id} disabled={busy} aria-pressed={operation === tool.id}
          onClick={() => {setOperation(tool.id); resetResult();}}>{tool.title}</button>)}
      </nav>
      <section aria-labelledby="tool-title">
        <h2 id="tool-title">{selected.title}</h2>
        <p>{selected.description}</p>
        {operation === 'tags' && <label><input type="checkbox" checked={includeCover} disabled={busy}
          onChange={event => {setIncludeCover(event.target.checked); resetResult();}}/> Incorpora la copertina</label>}
        <div className="actions">
          <button className="primary" disabled={busy} onClick={() => run()}>{operation === 'check' ? 'Avvia controllo' : 'Genera anteprima'}</button>
          {canApply && !confirm && <button onClick={() => setConfirm(true)}>Applica modifiche</button>}
        </div>
        {confirm && <div className="confirm">
          <p>Le modifiche verranno scritte nei file di <code>public/audio</code>.</p>
          <button className="primary" onClick={() => run(true)}>Conferma modifiche</button>{' '}
          <button onClick={() => setConfirm(false)}>Annulla</button>
        </div>}
        {error && <p role="alert">{error}</p>}
        {job && <div className="result">
          <p role="status"><strong>{busy ? 'Operazione in corso…' : job.state === 'failed' ? 'Operazione non riuscita' :
            mode === 'preview' ? 'Anteprima pronta' : mode === 'apply' ? 'Operazione terminata' : 'Controllo completato'}</strong></p>
          {job.reports.length > 0 && <ul>{job.reports.map(report => {
            if (report.name === 'bad_files.txt') {
              return <li key={report.name}>{report.empty
                ? <span className="report-ok">{report.name} · Nessun file con errori</span>
                : <a className="report-errors" href={report.url} download>{report.name} · File con errori</a>}</li>;
            }
            const category = operation === 'check' ? 'controllo' : 'modifiche';
            return <li key={report.name}>
              <a href={reportLink(category, {id:job.id, name:report.name})}>Apri report</a>
              {' · '}<a href={report.url} download>Scarica {report.name}</a>
            </li>;
          })}</ul>}
          {job.output && <details open={job.state === 'failed'}><summary>Dettagli operazione</summary>
            <pre>{job.output.replace(/\r(?!\n)/g, '\n')}</pre></details>}
        </div>}
      </section>
    </div>
  </main>;
}

createRoot(document.getElementById('root')).render(<App/>);
