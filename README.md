# Strumenti audio

Applicazione React locale. Apri PowerShell nella cartella del progetto con Node.js 22 (almeno 22.12), Python 3 e FFmpeg disponibili.

1. Esegui `npm install` e `py -3 -m pip install -r requirements.txt`.
2. Copia gli album in `public/audio`, una sottocartella per album. Il controllo FFmpeg legge anche sottocartelle più profonde.
3. Esegui `npm run dev` e apri http://127.0.0.1:5173. Il server usa la porta 5173, lasciando libera la 3000 per gli altri progetti. Per scegliere un'altra porta: `npm run dev -- --port 5174`. Se la porta scelta è occupata, il server segnala l'errore senza cambiare indirizzo automaticamente. Per provare la build, usa `npm run build` e `npm run preview` e apri l'indirizzo indicato nel terminale.

Per cambiare nomi o tag, genera l’anteprima, scarica il CSV e applica le modifiche se corrispondono a quelle attese. Lavora su copie se vuoi conservare gli originali. Gli strumenti riprendono le regole di rename_mp3_v2, inclusi i titoli specifici e le regole di scrittura dei tag. I report di ogni esecuzione sono salvati in `results`. La libreria resta in `public/audio`, fuori dalla build: il servizio locale la legge direttamente dal disco. L’app richiede il servizio locale per eseguire gli script.


Per controllare i file FLAC serve anche il comando flac (su Windows: `winget install --id Xiph.FLAC -e`). Un FLAC risulta OK solo se supera sia la decodifica FFmpeg sia il test `flac -t`.

## Cartelle Music del REDMI

Dalla pagina iniziale apri **Cartelle Music del REDMI** (`#/telefono`). Collega il REDMI Note 15 Pro 5G via USB, sbloccalo e seleziona **Trasferimento file**. La pagina elenca le cartelle direttamente contenute in `Memoria condivisa interna/Music`, con ricerca, paginazione e pulsante **Aggiorna elenco**. Include anche eventuali cartelle nascoste esposte dal telefono.

Questa funzione richiede Windows e il servizio locale avviato con `npm run dev` oppure `npm run preview`. Legge il dispositivo tramite Windows PowerShell e Shell.Application: non copia né modifica i file sul telefono. La libreria locale e gli strumenti di modifica continuano a usare `public/audio`.
