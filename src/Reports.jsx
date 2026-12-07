import React, {useEffect, useState} from 'react';

const pageSize = 50;
const formatDate = new Intl.DateTimeFormat('it-IT', {dateStyle:'short', timeStyle:'short'});
export const reportTitles = {
  controllo:'Report del controllo audio',
  modifiche:'Report di rinomine e tag',
};

export function reportLink(category, report) {
  return '#/report/' + category + (report ? '/' + report.id + '/' + report.name : '');
}

export function Reports({category, id, name, request}) {
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const base = '/api/reports/' + category;

  useEffect(() => {
    const controller = new AbortController();
    request(base, {signal:controller.signal})
      .then(data => setCatalog(data.reports))
      .catch(error => {if (!controller.signal.aborted) setCatalogError(error.message);});
    return () => controller.abort();
  }, [base, request]);

  const selected = id ? catalog?.find(report => report.id === id && report.name === name) : catalog?.[0];

  return <main>
    <p><a href="#">← Torna agli strumenti</a></p>
    <header><h1>{reportTitles[category]}</h1></header>
    <section className="report-page" aria-label="Risultati">
      {catalogError && <p role="alert">{catalogError}</p>}
      {!catalog && !catalogError && <p role="status">Caricamento dei report…</p>}
      {catalog?.length === 0 && <p>Non ci sono ancora report per questa pagina.</p>}
      {catalog?.length > 0 && <label className="report-select">Esecuzione
        <select value={selected ? selected.id + '/' + selected.name : ''} onChange={event => {
          const [reportId, reportName] = event.target.value.split('/');
          window.location.hash = reportLink(category, {id:reportId, name:reportName});
        }}>
          {!selected && <option value="" disabled>Scegli un report</option>}
          {catalog.map(report => <option key={report.id + '/' + report.name} value={report.id + '/' + report.name}>
            {report.title} · {formatDate.format(new Date(report.date))}
          </option>)}
        </select>
      </label>}
      {catalog?.length > 0 && !selected && <p role="alert">Il report richiesto non è disponibile.</p>}
      {selected && <ReportTable key={selected.id + '/' + selected.name}
        url={base + '/' + selected.id + '/' + selected.name} check={category === 'controllo'} request={request}/>}
    </section>
  </main>;
}

function ReportTable({url, check, request}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request(url, {signal:controller.signal}).then(setData)
      .catch(problem => {if (!controller.signal.aborted) setError(problem.message);});
    return () => controller.abort();
  }, [url, request]);

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Caricamento del report…</p>;

  const query = filter.trim().toLocaleLowerCase('it');
  const changedColumn = data.columns.indexOf('Cambia?');
  const rows = data.rows.filter(row =>
    (!onlyErrors || row[2] === 'ERROR') &&
    (!onlyChanged || row[changedColumn]?.trim().toUpperCase() === 'SI') &&
    (!query || row.some(cell => cell.toLocaleLowerCase('it').includes(query))));
  const pages = Math.ceil(rows.length / pageSize);
  const errorCount = check ? data.rows.filter(row => row[2] === 'ERROR').length : 0;

  return <>
    <p>{data.rows.length} {check ? 'file controllati' : 'voci nel report'}
      {check && <> · <span className={errorCount ? 'report-errors' : 'report-ok'}>
        {errorCount ? errorCount + ' con errori' : 'Nessun file con errori'}
      </span></>}
    </p>
    <div className="report-filters">
      <label>Cerca <input type="search" value={filter} onChange={event => {
        setFilter(event.target.value); setPage(0);
      }}/></label>
      {check && <label><input type="checkbox" checked={onlyErrors} onChange={event => {
        setOnlyErrors(event.target.checked); setPage(0);
      }}/> Solo file con errori</label>}
      {changedColumn >= 0 && <label><input type="checkbox" checked={onlyChanged} onChange={event => {
        setOnlyChanged(event.target.checked); setPage(0);
      }}/> Solo nomi cambiati</label>}
    </div>
    {rows.length === 0 ? <p role="status">Nessuna voce da mostrare.</p>
      : <div className="table-scroll">
        <table aria-label="Contenuto del report">
          <thead><tr>{data.columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
          <tbody>{rows.slice(page * pageSize, (page + 1) * pageSize).map((row, i) => <tr key={i}>
            {row.map((cell, j) => <td key={j} className={check && j === 2
              ? (cell === 'OK' ? 'report-ok' : 'report-errors') : undefined}>{cell || '—'}</td>)}
          </tr>)}</tbody>
        </table>
      </div>}
    {pages > 1 && <div className="actions" aria-label="Pagine del report">
      <button disabled={page === 0} onClick={() => setPage(page - 1)}>Indietro</button>
      <span>Pagina {page + 1} di {pages}</span>
      <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Avanti</button>
    </div>}
  </>;
}

