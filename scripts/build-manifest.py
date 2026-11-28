"""
Regenerates cards/manifest.json by listing every *.json file in cards/
(except manifest.json itself). Run this each time a new card deck lands
in cards/ (e.g. after J2 drops a new book's cards), then commit + push.

This is the only "build step" in the whole project — there's no bundler,
no npm, nothing else to run. app.js reads cards/manifest.json at runtime
to know which files to load, and sw.js reads the same manifest to know
which files to precache for offline use, so this one file is the single
source of truth for "what decks exist" and nothing else needs editing
by hand when a deck is added or removed.

Usage:  python scripts/build-manifest.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
CARDS_DIR = os.path.normpath(os.path.join(HERE, "..", "cards"))
MANIFEST_PATH = os.path.join(CARDS_DIR, "manifest.json")

def main():
    files = sorted(
        f for f in os.listdir(CARDS_DIR)
        if f.lower().endswith(".json") and f != "manifest.json"
    )
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(files, f, indent=2)
        f.write("\n")
    print(f"wrote {MANIFEST_PATH} with {len(files)} deck file(s): {files}")

if __name__ == "__main__":
    main()
