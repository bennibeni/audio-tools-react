import React, {useEffect, useState} from 'react';
import {request} from './request.js';

const pageSize = 50;
export function PhoneMusic() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setData(null);
    request('/api/phone/music', {signal:controller.signal})
      .then(result => {if (!controller.signal.aborted) {setData(result); setPage(0);}})
      .catch(problem => {if (!controller.signal.aborted) setError(problem.message);})
      .finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [revision]);

  const folders = data?.folders.filter(name => name.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'))) ?? [];
  const pages = Math.ceil(folders.length / pageSize);
  return <main>
    <p><a href="#">← Torna agli strumenti</a></p>
    <header>
      <h1>Music del REDMI</h1>
      <p>Questo PC → REDMI Note 15 Pro 5G → Memoria condivisa interna → Music</p>
      <p>Cartelle direttamente contenute in Music. Accesso in sola lettura.</p>
    </header>
    <section className="report-page" aria-labelledby="phone-folders-title" aria-busy={loading}>
      <div className="library-heading">
        <h2 id="phone-folders-title">Cartelle sul telefono</h2>
        <button disabled={loading} onClick={() => setRevision(value => value + 1)}>Aggiorna elenco</button>
      </div>
      {loading && <p role="status">Lettura del telefono in corso…</p>}
      {error && <p role="alert">{error}</p>}
      {data && <>
        <p role="status">{data.folders.length} cartelle · Ultima lettura: {new Date(data.updatedAt).toLocaleString('it-IT')}</p>
        <div className="report-filters"><label>Cerca cartella <input type="search" value={query}
          onChange={event => {setQuery(event.target.value); setPage(0);}}/></label></div>
        {folders.length === 0 ? <p role="status">{data.folders.length ? 'Nessuna cartella corrisponde alla ricerca.' : 'Music non contiene cartelle.'}</p>
          : <>
            <p>{folders.length} cartelle visualizzabili</p>
            <div className="table-scroll"><table aria-labelledby="phone-folders-title">
              <thead><tr><th scope="col">Nome cartella</th></tr></thead>
              <tbody>{folders.slice(page * pageSize, (page + 1) * pageSize).map(name => <tr key={name}><td>{name}</td></tr>)}</tbody>
            </table></div>
            {pages > 1 && <div className="actions" aria-label="Pagine delle cartelle">
              <button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Indietro</button>
              <span>Pagina {page + 1} di {pages}</span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)}>Avanti</button>
            </div>}
          </>}
      </>}
    </section>
  </main>;
}
