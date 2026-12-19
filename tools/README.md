# Daten neu bauen
- Pokémon-Texte: `git clone --depth 1 https://github.com/tcgdex/cards-database /home/claude/src/cards-database`, dann `python3 tools/build_pkmn.py .` (pip install json5). Liest die TS-Dateien nur als Daten.
- One Piece: `git clone --depth 1 https://github.com/buhbbl/punk-records /home/claude/src/punk-records`, dann `python3 tools/build_op.py .`
