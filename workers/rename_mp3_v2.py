"""
Rinomina delle tracce MP3 e FLAC in "public/audio":
  1) uniforma il formato "NN - Titolo" mantenendo l’estensione (come lo script precedente)
  2) applica le correzioni specifiche (errori reali + cosmetici) individuate
     confrontando i titoli con le fonti ufficiali (Wikipedia/Discogs)

USO:
  ANTEPRIMA (default, non tocca nulla):
      python rename_mp3_v2.py "public/audio"

  RINOMINA VERA E PROPRIA:
      python rename_mp3_v2.py "public/audio" --apply

Il numero di traccia già presente nel nome viene mantenuto: le tracce mancanti
restano mancanti (e sono segnalate) e i file senza numero non vengono rinominati
ma solo segnalati nel log, invece di ricevere un numero in base all'ordine alfabetico.

Le correzioni sono applicate SOLO se il nome del file corrisponde esattamente
a quello atteso "prima" della correzione (per sicurezza: se hai già rinominato
qualcosa a mano, quel file viene semplicemente ignorato invece di rischiare
un rinomina sbagliata).
"""

import argparse
import csv
import os
import re
import sys

# ---------------------------------------------------------------------------
# Correzioni specifiche: {numero_cartella: {nome_attuale_senza_estensione: nome_nuovo_senza_estensione}}
# numero_cartella = numero iniziale nel nome della cartella (es. "11. Miles Davis...")
# ---------------------------------------------------------------------------
CORRECTIONS = {
    6: {  # Jaco Pastorius
        "02 - Come On, Come Over": "02 - Come On, Come Over (featuring Sam & Dave)",
    },
    8: {  # Romantic Warrior
        "06 - Duel of the Jester and the Tyrant": "06 - Duel of the Jester and the Tyrant (Parts I and II)",
    },
    9: {  # Electric Guitarist
        "02 - Frienship": "02 - Friendship",
        "04 - Do You Hear The Voices You Left Behind_": "04 - Do You Hear the Voices That You Left Behind_",
    },
    11: {  # Star People: tracce 4 e 6 scambiate
        "04 - Star On Cicely": "06 - Star on Cicely",
        "06 - Star People": "04 - Star People",
    },
    12: {  # Decoy
        "03 - Code MD": "03 - Code M.D.",
    },
    14: {  # Music from Siesta: riformattazione stile ufficiale (virgole, slash, numeri arabi)
        "01 - Lost In Madrid Part I": "01 - Lost in Madrid, Part 1",
        "02 - Siesta - Kitt's Kiss - Lost In Madrid Part II": "02 - Siesta - Kitt's Kiss - Lost in Madrid, Part 2",
        "03 - Theme For Augustine - Wind - Seduction - Kiss": "03 - Theme for Augustine - Wind - Seduction - Kiss",
        "05 - Lost In Madrid Part III": "05 - Lost in Madrid, Part 3",
        "07 - Lost In Madrid Part IV - Rat Dance - The Call": "07 - Lost in Madrid, Part 4 - Rat Dance - The Call",
        "08 - Claire - Lost In Madrid Part V": "08 - Claire - Lost in Madrid, Part 5",
    },
    16: {  # Jigsaw: rotazione 1-2-3
        "01 - Loose Ends": "02 - Loose Ends",
        "02 - To Let You Know": "03 - To Let You Know",
        "03 - Another Way Around": "01 - Another Way Around",
    },
    17: {  # Hand Jive
        "07 - Golden Gaze": "07 - Golden Daze",
    },
}

# Note: M2 traccia 15 ("Ozell (interlude 4)" vs "Boomerang Reprise" su Wikipedia)
# NON viene toccata: potrebbe trattarsi di un'edizione diversa, va verificata
# ad orecchio prima di rinominare.


def clean_title(raw):
    t = raw.replace("`", "'")
    # Le parentesi possono contenere l'intero titolo, non solo un prefisso.
    if t.startswith("[") and t.endswith("]") and t.count("[") == 1:
        t = t[1:-1]
    else:
        t = re.sub(r"^\[[^\]]*\]\s*(?=\S)", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"^[\-\.\s]+", "", t)
    return t


def split_leading_number(name):
    """Ritorna (numero, resto); numero è None se il nome non inizia con un numero di traccia."""
    m = re.match(r"^\(?(\d{1,3})\)?[\.\-\s]+(.*)$", name)
    if m:
        return int(m.group(1)), m.group(2)
    m = re.match(r"^(\d{1,3})(\D.*)$", name)
    if m:
        return int(m.group(1)), m.group(2)
    return None, name


def strip_leading_number(name):
    return split_leading_number(name)[1]


def missing_numbers(numbers):
    """Numeri da 1 al massimo presente che non compaiono tra le tracce."""
    present = set(numbers)
    return [n for n in range(1, max(present, default=0) + 1) if n not in present]


def get_folder_number(folder_name):
    m = re.match(r"^(\d+)\.", folder_name)
    return int(m.group(1)) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "root", help="Cartella radice, es. public/audio"
    )
    ap.add_argument(
        "--apply",
        action="store_true",
        help="Esegue davvero la rinomina (senza questo flag è solo anteprima)",
    )
    ap.add_argument(
        "--log", default="rename_log.csv", help="Percorso del file di log CSV"
    )
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    if not os.path.isdir(root):
        print(f"Cartella non trovata: {root}")
        sys.exit(1)

    for folder in sorted(os.listdir(root)):
        directory = os.path.join(root, folder)
        if not os.path.isdir(directory):
            continue
        for name in os.listdir(directory):
            if os.path.isfile(os.path.join(directory, name)) and os.path.splitext(name)[1].lower() in {".mp3", ".flac"}:
                title = clean_title(strip_leading_number(os.path.splitext(name)[0]))
                if not title or not any(c.isalnum() for c in title):
                    raise ValueError(f"Rinomina interrotta: titolo vuoto per {folder}/{name}")

    rows = []
    n_total = 0
    n_format_changed = 0
    n_corrections_applied = 0
    n_unnumbered = 0
    warnings = []

    for entry in sorted(os.listdir(root)):
        folder = os.path.join(root, entry)
        if not os.path.isdir(folder):
            continue

        album_num = get_folder_number(entry)
        corrections = CORRECTIONS.get(album_num, {}) if album_num is not None else {}

        tracks = sorted(
            name for name in os.listdir(folder)
            if os.path.splitext(name)[1].lower() in {".mp3", ".flac"}
            and os.path.isfile(os.path.join(folder, name))
        )

        # --- fase 1: calcola il nome "formato standard" per ogni file, mantenendo il suo numero ---
        step1 = {}  # original filename -> name dopo normalizzazione formato (senza estensione)
        unnumbered = []
        numbers = {}  # estensione -> numeri di traccia trovati
        for original in tracks:
            name_no_ext, extension = os.path.splitext(original)
            number, rest = split_leading_number(name_no_ext)
            title = clean_title(rest)
            if not title or not any(c.isalnum() for c in title):
                raise ValueError(f"Rinomina interrotta: titolo vuoto per {entry}/{original}")
            if number is None:
                unnumbered.append(original)
                continue
            numbers.setdefault(extension.lower(), []).append(number)
            step1[original] = f"{number:02d} - {title}"

        all_numbers = [n for values in numbers.values() for n in values]
        missing = missing_numbers(all_numbers)
        if missing:
            warnings.append(f"{entry}: mancano le tracce {', '.join(map(str, missing))}")
        for extension, values in sorted(numbers.items()):
            duplicates = sorted({n for n in values if values.count(n) > 1})
            if duplicates:
                warnings.append(f"{entry}: numero ripetuto tra i file {extension} - {', '.join(map(str, duplicates))}")
        if unnumbered:
            warnings.append(f"{entry}: {len(unnumbered)} file senza numero di traccia, lasciati invariati")

        # --- fase 2: applica le correzioni specifiche sul nome standardizzato ---
        final_names = {}
        for original, standardized in step1.items():
            final = corrections.get(standardized, standardized)
            stem, extension = os.path.splitext(original)
            final_names[original] = final + extension
            n_total += 1
            if standardized != stem:
                n_format_changed += 1
            if final != standardized:
                n_corrections_applied += 1

        # --- log per questa cartella ---
        for original, new_full in final_names.items():
            changed = original != new_full
            rows.append([entry, original, new_full, "SI" if changed else "no"])
        for original in unnumbered:
            n_total += 1
            n_unnumbered += 1
            rows.append([entry, original, original, "NO - senza numero di traccia"])

        # --- fase 3: rinomina reale, in due passaggi per evitare collisioni (swap/rotazioni) ---
        if args.apply:
            temp_map = {}
            for original, final_name in final_names.items():
                if original == final_name:
                    continue
                old_path = os.path.join(folder, original)
                temp_path = os.path.join(folder, original + ".tmp_rename")
                os.rename(old_path, temp_path)
                temp_map[temp_path] = final_name

            for temp_path, final_name in temp_map.items():
                final_path = os.path.join(folder, final_name)
                if os.path.exists(final_path):
                    base, ext = os.path.splitext(final_path)
                    i = 2
                    while os.path.exists(f"{base} ({i}){ext}"):
                        i += 1
                    final_path = f"{base} ({i}){ext}"
                os.rename(temp_path, final_path)

    with open(args.log, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Cartella", "Nome attuale", "Nome nuovo", "Cambia?"])
        w.writerows(rows)

    modalita = "APPLICATA" if args.apply else "ANTEPRIMA (nessun file modificato)"
    print(f"Modalità: {modalita}")
    print(f"File MP3 e FLAC totali: {n_total}")
    print(f"  - modifiche solo di formato: {n_format_changed}")
    print(f"  - correzioni reali/cosmetiche applicate: {n_corrections_applied}")
    print(f"  - senza numero di traccia, lasciati invariati: {n_unnumbered}")
    if warnings:
        print("\nDa controllare:")
        for warning in warnings:
            print(f"  [ATTENZIONE] {warning}")
    print(f"Log salvato in: {os.path.abspath(args.log)}")
    if not args.apply:
        print("\nControlla il log, poi rilancia con --apply per rinominare davvero.")


if __name__ == "__main__":
    main()
