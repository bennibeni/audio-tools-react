"""
Scrive i metatag ID3 (artista, album, anno, numero traccia, titolo, copertina)
sugli mp3 in "public/audio", ricavandoli dai nomi di cartelle e file.

Si aspetta:
  - cartelle nel formato "Artista - Album", con numero iniziale e anno facoltativi
  - file con numero iniziale, ad esempio "NN - Titolo.mp3" o "NN  Titolo.mp3"

USO:
  ANTEPRIMA (default, non scrive nulla, mostra solo cosa farebbe):
      python tag_mp3.py "public/audio"

  SCRITTURA VERA E PROPRIA:
      python tag_mp3.py "public/audio" --apply

  SENZA copertina incorporata (solo testo):
      python tag_mp3.py "public/audio" --apply --no-cover

Richiede: pip install mutagen
"""

import argparse
import csv
import os
import re
import stat
import sys

try:
    from mutagen.id3 import (
        APIC,
        ID3,
        TALB,
        TCON,
        TDRC,
        TIT2,
        TPE1,
        TPE2,
        TRCK,
        ID3NoHeaderError,
    )
    from mutagen.mp3 import MP3
except ImportError:
    print("Manca la libreria 'mutagen'. Installala con:  pip install mutagen")
    sys.exit(1)

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp"}
GENRE = "Jazz-Rock / Fusion"

FOLDER_RE = re.compile(r"^\d+\.\s*(.+?)\s*[-\u2013\u2014]\s*(.+?)\s*\((\d{4})\)\s*$")
FOLDER_SIMPLE_RE = re.compile(r"^(.+?)\s+[-\u2013\u2014]\s+(.+)$")
TRACK_RE = re.compile(r"^(\d{1,3})(?:\s*[-\u2013\u2014]\s*|\.\s*|\s+)(\S.*)$")


def parse_folder(name):
    """Ritorna (artista, album, anno) oppure None se non riconosciuta."""
    name = name.strip()
    legacy = FOLDER_RE.fullmatch(name)
    if legacy:
        artist, album, year = legacy.groups()
        return artist.strip(), album.strip(), year

    name = re.sub(r"^\d+\.\s*", "", name)
    match = FOLDER_SIMPLE_RE.fullmatch(name)
    if not match:
        return None
    artist, album = (part.strip() for part in match.groups())
    year_suffix = re.fullmatch(r"(.+?)\s*\((\d{4})\)", album)
    if year_suffix:
        album, year = year_suffix.groups()
        return artist, album.strip(), year
    return artist, album, None


def parse_track_file(name_no_ext):
    m = TRACK_RE.match(name_no_ext)
    if not m:
        return None
    track_num, title = m.groups()
    title = title.strip()
    if not any(c.isalnum() for c in title):
        return None
    return int(track_num), title


def find_cover_image(folder):
    """Cerca il file immagine migliore nella cartella (preferendo 'front')."""
    candidates = []
    for fname in os.listdir(folder):
        ext = os.path.splitext(fname)[1].lower()
        if ext in IMAGE_EXTENSIONS:
            candidates.append(fname)
    if not candidates:
        return None
    for c in candidates:
        if "front" in c.lower():
            return c
    for c in candidates:
        if "cover" in c.lower():
            return c
    return min(candidates)



def save_tags(audio, path):
    """Consente la scrittura su file di sola lettura Windows, poi li ripristina."""
    original_mode = os.stat(path).st_mode
    readonly = os.name == "nt" and not (original_mode & stat.S_IWRITE)
    if readonly:
        os.chmod(path, original_mode | stat.S_IWRITE)
    try:
        audio.save(v2_version=3)
    finally:
        if readonly:
            os.chmod(path, original_mode)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "root", help="Cartella radice, es. public/audio"
    )
    ap.add_argument(
        "--apply",
        action="store_true",
        help="Scrive davvero i tag (senza questo flag è solo anteprima)",
    )
    ap.add_argument(
        "--no-cover", action="store_true", help="Non incorporare la copertina nei tag"
    )
    ap.add_argument("--log", default="tag_log.csv", help="Percorso del file di log CSV")
    args = ap.parse_args()

    root = os.path.abspath(args.root)
    if not os.path.isdir(root):
        print(f"Cartella non trovata: {root}")
        sys.exit(1)

    rows = []
    n_total = 0
    n_ok = 0
    n_skipped = 0
    n_cover_embedded = 0
    n_composer_removed = 0
    n_comment_removed = 0
    n_discnum_removed = 0

    for entry in sorted(os.listdir(root)):
        folder = os.path.join(root, entry)
        if not os.path.isdir(folder):
            continue

        parsed = parse_folder(entry)
        if not parsed:
            print(f"[SALTATA] Cartella non riconosciuta: {entry}")
            continue
        artist, album, year = parsed

        cover_file = None if args.no_cover else find_cover_image(folder)
        cover_data = None
        cover_mime = None
        if cover_file:
            cover_path = os.path.join(folder, cover_file)
            with open(cover_path, "rb") as f:
                cover_data = f.read()
            ext = os.path.splitext(cover_file)[1].lower()
            cover_mime = "image/png" if ext == ".png" else "image/jpeg"

        tracks = sorted(
            name for name in os.listdir(folder)
            if os.path.splitext(name)[1].lower() in {".mp3", ".flac"}
            and os.path.isfile(os.path.join(folder, name))
        )
        mp3s = [name for name in tracks if name.lower().endswith(".mp3")]
        total_tracks = len(tracks)

        year_detail = year or "invariato"
        for fname in mp3s:
            n_total += 1
            name_no_ext = fname[:-4]
            parsed_track = parse_track_file(name_no_ext)
            if not parsed_track:
                print(f"[SALTATO] File non riconosciuto: {entry}/{fname}")
                n_skipped += 1
                rows.append([entry, fname, "SALTATO - formato non riconosciuto"])
                continue
            track_num, title = parsed_track

            rows.append(
                [
                    entry,
                    fname,
                    (
                        f"artista='{artist}' album='{album}' anno={year_detail} "
                        f"traccia={track_num}/{total_tracks} titolo='{title}' "
                        f"cover={'si (' + cover_file + ')' if cover_file else 'no'}"
                    ),
                ]
            )
            n_ok += 1

            if args.apply:
                fpath = os.path.join(folder, fname)
                try:
                    audio = MP3(fpath, ID3=ID3)
                    if audio.tags is None:
                        audio.add_tags()
                except ID3NoHeaderError:
                    audio = MP3(fpath)
                    audio.add_tags()

                tags = audio.tags
                if tags is None:
                    audio.add_tags()
                    tags = audio.tags
                if tags is None:
                    raise RuntimeError(
                        f"Impossibile inizializzare i tag ID3 per {fpath}"
                    )

                tags["TIT2"] = TIT2(encoding=3, text=title)
                tags["TPE1"] = TPE1(encoding=3, text=artist)  # Artista
                tags["TPE2"] = TPE2(encoding=3, text=artist)  # Artista album = Artista
                tags["TALB"] = TALB(encoding=3, text=album)  # Album
                tags["TRCK"] = TRCK(encoding=3, text=f"{track_num}/{total_tracks}")
                if year is not None:
                    tags["TDRC"] = TDRC(encoding=3, text=year)
                tags["TCON"] = TCON(encoding=3, text=GENRE)  # Genere

                # rimuove campi non necessari (eventualmente presenti nei tag originali)
                if tags.getall("TCOM"):
                    n_composer_removed += 1
                if tags.getall("COMM"):
                    n_comment_removed += 1
                if tags.getall("TPOS"):
                    n_discnum_removed += 1
                tags.delall("TCOM")  # Compositore
                tags.delall("COMM")  # Commento
                tags.delall("TPOS")  # Numero disco / disco di un set

                if cover_data:
                    # rimuove eventuali copertine già presenti prima di aggiungere la nuova
                    tags.delall("APIC")
                    tags.add(
                        APIC(
                            encoding=3,
                            mime=cover_mime,
                            type=3,  # cover (front)
                            desc="Cover",
                            data=cover_data,
                        )
                    )
                    n_cover_embedded += 1

                save_tags(audio, fpath)

    with open(args.log, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Cartella", "File", "Dettaglio"])
        w.writerows(rows)

    modalita = "APPLICATA" if args.apply else "ANTEPRIMA (nessun tag scritto)"
    print(f"\nModalità: {modalita}")
    processed_label = "taggati" if args.apply else "da taggare"
    print(f"File MP3 esaminati: {n_total}  |  {processed_label}: {n_ok}  |  saltati: {n_skipped}")
    if args.apply and not args.no_cover:
        print(f"Copertine incorporate: {n_cover_embedded}")
    if args.apply:
        print(
            f"Campi rimossi - compositore: {n_composer_removed} | commento: {n_comment_removed} | numero disco: {n_discnum_removed}"
        )
    print(f"Log salvato in: {os.path.abspath(args.log)}")
    if not args.apply:
        print(
            "\nControlla il log, poi rilancia con --apply per scrivere davvero i tag."
        )


if __name__ == "__main__":
    main()
