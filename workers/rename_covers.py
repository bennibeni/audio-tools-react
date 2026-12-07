"""
Rinomina i file NON mp3 (copertine, booklet, cd art, ecc.) in "public/audio"
aggiungendo il prefisso "(cover) " davanti al nome originale, per
distinguerli a colpo d'occhio dalle tracce audio.

Esempi:
  Front.jpg                          -> (cover) Front.jpg
  cover.jpg                          -> (cover) cover.jpg
  booklet 1.jpg                      -> (cover) booklet 1.jpg
  Miles_Davis_In_A_Silent_Way-back.jpg -> (cover) Miles_Davis_In_A_Silent_Way-back.jpg

Se un file ha già il prefisso "(cover) " viene lasciato invariato (script
sicuro da rilanciare più volte).

USO:
  ANTEPRIMA (default, non tocca nulla):
      python rename_covers.py "public/audio"

  RINOMINA VERA E PROPRIA:
      python rename_covers.py "public/audio" --apply

Per cambiare il prefisso, modifica la costante PREFIX qui sotto.
"""

import argparse
import csv
import os
import sys

PREFIX = "(cover) "

# estensioni che NON vengono toccate (le tracce audio)
AUDIO_EXTENSIONS = {".mp3", ".flac", ".wav", ".m4a", ".aac", ".ogg", ".wma"}


def unique_path(path):
    if not os.path.exists(path):
        return path
    base, ext = os.path.splitext(path)
    i = 2
    while os.path.exists(f"{base} ({i}){ext}"):
        i += 1
    return f"{base} ({i}){ext}"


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
        "--prefix", default=PREFIX, help=f'Prefisso da usare (default: "{PREFIX}")'
    )
    ap.add_argument(
        "--log", default="rename_covers_log.csv", help="Percorso del file di log CSV"
    )
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    if not os.path.isdir(root):
        print(f"Cartella non trovata: {root}")
        sys.exit(1)

    prefix = args.prefix
    rows = []
    n_total = 0
    n_changed = 0
    n_skipped_already = 0

    for entry in sorted(os.listdir(root)):
        folder = os.path.join(root, entry)
        if not os.path.isdir(folder):
            continue

        for fname in sorted(os.listdir(folder)):
            fpath = os.path.join(folder, fname)
            if not os.path.isfile(fpath):
                continue

            ext = os.path.splitext(fname)[1].lower()
            if ext in AUDIO_EXTENSIONS:
                continue  # non tocchiamo le tracce audio

            n_total += 1

            if fname.startswith(prefix):
                n_skipped_already += 1
                rows.append([entry, fname, fname, "no (già presente)"])
                continue

            new_name = prefix + fname
            rows.append([entry, fname, new_name, "SI"])
            n_changed += 1

            if args.apply:
                new_path = unique_path(os.path.join(folder, new_name))
                os.rename(fpath, new_path)

    with open(args.log, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Cartella", "Nome attuale", "Nome nuovo", "Cambia?"])
        w.writerows(rows)

    modalita = "APPLICATA" if args.apply else "ANTEPRIMA (nessun file modificato)"
    print(f"Modalità: {modalita}")
    print(f"File non-mp3 totali: {n_total}")
    print(f"  - da rinominare: {n_changed}")
    print(f"  - già con prefisso: {n_skipped_already}")
    print(f"Log salvato in: {os.path.abspath(args.log)}")
    if not args.apply:
        print("\nControlla il log, poi rilancia con --apply per rinominare davvero.")


if __name__ == "__main__":
    main()
