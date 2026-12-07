import argparse
import csv
import os
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from tqdm import tqdm

# ======================================
# CONFIGURAZIONE
# ======================================


EXTENSIONS = {
    ".mp3",
    ".flac",
    ".wav",
    ".m4a",
    ".ogg",
    ".aac",
    ".opus",
}

MAX_WORKERS = min(32, (os.cpu_count() or 1) * 2)

REPORT_DIR = Path("reports")
REPORT_DIR.mkdir(exist_ok=True)

CSV_FILE = REPORT_DIR / "audio_report.csv"
BAD_FILE = REPORT_DIR / "bad_files.txt"

# ======================================


def find_flac():
    executable = shutil.which("flac")
    if executable:
        return executable
    if os.name == "nt":
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as key:
                user_path, _ = winreg.QueryValueEx(key, "Path")
        except OSError:
            return None
        return shutil.which("flac", path=os.path.expandvars(user_path))
    return None


def check_file(file, flac_executable):
    extension = file.suffix.lower()
    checks = [("FFmpeg", ["ffmpeg", "-v", "error", "-i", str(file), "-f", "null", "-"])]
    if extension == ".flac":
        checks.append(("flac -t", [flac_executable, "-s", "-t", "--", str(file)]))

    errors = []
    for name, command in checks:
        result = subprocess.run(
            command, capture_output=True, text=True, errors="replace", check=False
        )
        diagnostic = result.stderr.strip()
        if result.returncode != 0 or (name == "FFmpeg" and diagnostic):
            detail = diagnostic or result.stdout.strip() or f"codice di uscita {result.returncode}"
            errors.append(f"{name}: {' | '.join(detail.splitlines())}")

    return str(file), extension, "ERROR" if errors else "OK", " | ".join(errors)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('root', type=Path)
    root = parser.parse_args().root
    if not root.is_dir():
        parser.error(f'Cartella non trovata: {root}')

    files = []

    for ext in EXTENSIONS:
        files.extend(root.rglob(f"*{ext}"))

    flac_executable = None
    if any(file.suffix.lower() == ".flac" for file in files):
        flac_executable = find_flac()
        if flac_executable is None:
            parser.exit(1, "Controllo non eseguito: installa il comando flac per verificare i file FLAC.\n")

    print(f"Trovati {len(files):,} file audio.\n")

    results = []

    with ThreadPoolExecutor(MAX_WORKERS) as pool:
        futures = [pool.submit(check_file, f, flac_executable) for f in files]

        for future in tqdm(as_completed(futures), total=len(futures)):
            file, extension, status, error = future.result()
            relative_file = Path(file).relative_to(root).as_posix()
            results.append((relative_file, extension, status, error.replace(file, relative_file)))

    with open(CSV_FILE, "w", newline="", encoding="utf8") as csvfile:
        writer = csv.writer(csvfile)

        writer.writerow(["File", "Formato", "Stato", "Errore"])

        for row in sorted(results):
            writer.writerow(row)

    with open(BAD_FILE, "w", encoding="utf8") as f:
        for row in results:
            if row[2] == "ERROR":
                f.write(row[0] + "\n")

    ok = sum(r[2] == "OK" for r in results)
    bad = len(results) - ok

    print()
    print("=====================================")
    print(f"Totale : {len(results):,}")
    print(f"OK     : {ok:,}")
    print(f"Errori : {bad:,}")
    print()
    print("Report salvati in:")
    print(CSV_FILE)
    print(BAD_FILE)


if __name__ == "__main__":
    main()

