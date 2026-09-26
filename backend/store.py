"""Lossless immutable snapshot storage plus relational, vintage-aware queries."""
import hashlib
import json
import os
import sqlite3
import subprocess
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / 'var/macro.sqlite3'

@contextmanager
def connect(db, readonly=False):
    conn = sqlite3.connect(Path(db).resolve().as_uri() + '?mode=ro', uri=True) if readonly else sqlite3.connect(db)
    conn.execute('PRAGMA foreign_keys=ON')
    try:
        with conn:
            yield conn
    finally:
        conn.close()

def migrate(source, db):
    source, db = Path(source).resolve(), Path(db)
    # The existing validator remains the authority on units, dates and chart semantics.
    result = subprocess.run(['node', str(ROOT/'scripts/check-macro-data.mjs')], env={**os.environ, 'MACRO_DATA_ROOT': str(source)}, cwd=ROOT, capture_output=True)
    if result.returncode:
        raise ValueError('Snapshot validation failed: ' + result.stderr.decode())
    files = {str(p.relative_to(source)): p.read_bytes() for p in sorted(source.rglob('*.json'))}
    db.parent.mkdir(parents=True, exist_ok=True)
    with connect(db) as conn:
        if conn.execute('PRAGMA user_version').fetchone()[0] not in (0, 1):
            raise ValueError('Unsupported database schema version')
        conn.executescript((ROOT/'backend/schema.sql').read_text())
        for name, raw in files.items():
            if name == 'current.json':
                continue
            old = conn.execute('SELECT content FROM files WHERE path=?', (name,)).fetchone()
            if old and old[0] != raw:
                raise ValueError('Immutable file conflict: ' + name)
            if name.startswith(('series/', 'charts/')):
                if hashlib.sha256(raw).hexdigest() != Path(name).stem:
                    raise ValueError('Object hash mismatch: ' + name)
            if old:
                continue
            conn.execute('INSERT INTO files VALUES (?,?)', (name, raw))
            obj = json.loads(raw)
            digest = Path(name).stem
            if name.startswith('series/'):
                conn.execute('INSERT OR IGNORE INTO series VALUES (?)', (obj['seriesId'],))
                metadata = {k:v for k,v in obj.items() if k not in ('points', 'sources')}
                conn.execute('INSERT INTO series_versions VALUES (?,?,?)', (digest, obj['seriesId'], json.dumps(metadata)))
                for ref, metadata in obj['sources'].items():
                    conn.execute('INSERT INTO sources VALUES (?,?,?)', (digest, ref, json.dumps(metadata)))
                conn.executemany('INSERT INTO observations VALUES (?,?,?,?,?,?)', [(digest,p['period'],p['value'],p['status'],p['sourceRef'],json.dumps(p)) for p in obj['points']])
            elif name.startswith('charts/'):
                conn.execute('INSERT INTO charts VALUES (?,?,?)', (digest,obj['chartId'],json.dumps(obj)))
        # References inserted after all immutable objects.
        for name, raw in files.items():
            if not name.startswith('releases/'):
                continue
            release = json.loads(raw)
            rid = release['releaseId']
            conn.execute('INSERT OR IGNORE INTO releases VALUES (?,?)', (rid,raw.decode()))
            for sid, ref in release['series'].items():
                conn.execute('INSERT OR IGNORE INTO release_series VALUES (?,?,?)', (rid,sid,ref['sha256']))
            for cid, ref in release['charts'].items():
                conn.execute('INSERT OR IGNORE INTO release_charts VALUES (?,?,?)', (rid,cid,ref['sha256']))
        selected = json.loads(files['current.json'])['releaseId']
        previous = conn.execute("SELECT value FROM settings WHERE key='current'" ).fetchone()
        # An older archive may not silently rewind an independently newer database.
        if previous and previous[0] != selected:
            cursor, seen = selected, set()
            while cursor and cursor != previous[0] and cursor not in seen:
                seen.add(cursor)
                row = conn.execute('SELECT metadata FROM releases WHERE id=?', (cursor,)).fetchone()
                cursor = json.loads(row[0]).get('parentReleaseId') if row else None
            if cursor != previous[0]:
                raise ValueError('Import would rewind or fork current release')
        conn.execute("INSERT OR REPLACE INTO settings VALUES ('current',?)", (selected,))
        conn.execute('INSERT OR REPLACE INTO files VALUES (?,?)', ('current.json',files['current.json']))

def export(db, output):
    output = Path(output).resolve()
    archive = (ROOT/'src/data/macro').resolve()
    if output == archive or archive in output.parents:
        raise ValueError('Export must not overwrite the source archive')
    with connect(db, readonly=True) as conn:
        rows = conn.execute('SELECT path,content FROM files ORDER BY path').fetchall()
        if not rows:
            raise ValueError('Empty database')
        for name, raw in rows:
            target = (output/name).resolve()
            if output not in target.parents:
                raise ValueError('Unsafe export path')
            target.parent.mkdir(parents=True, exist_ok=True)
            temp = target.with_suffix('.tmp')
            temp.write_bytes(raw)
            temp.replace(target)

def release(conn, rid=None):
    if rid is None:
        row = conn.execute("SELECT value FROM settings WHERE key='current'").fetchone()
        if not row:
            raise KeyError('No current release')
        rid = row[0]
    row = conn.execute('SELECT metadata FROM releases WHERE id=?', (rid,)).fetchone()
    if not row:
        raise KeyError('Unknown release')
    return json.loads(row[0])

def series(conn, sid, rid=None):
    selected = release(conn, rid)
    row = conn.execute('SELECT v.hash,v.metadata FROM release_series r JOIN series_versions v ON v.hash=r.version_hash WHERE r.release_id=? AND r.series_id=?', (selected['releaseId'],sid)).fetchone()
    if not row:
        raise KeyError('Unknown series in release')
    digest, metadata = row
    result = json.loads(metadata)
    result['sources'] = {ref:json.loads(raw) for ref,raw in conn.execute('SELECT ref,metadata FROM sources WHERE version_hash=?', (digest,))}
    result['points'] = [json.loads(raw) for (raw,) in conn.execute('SELECT payload FROM observations WHERE version_hash=? ORDER BY period', (digest,))]
    return result
