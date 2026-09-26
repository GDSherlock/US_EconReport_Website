import json
import tempfile
import unittest
from pathlib import Path

class StoreTest(unittest.TestCase):
    def test_roundtrip_and_idempotency(self):
        from backend.store import migrate, export, connect, series
        source = Path('src/data/macro')
        with tempfile.TemporaryDirectory() as tmp:
            db, output = Path(tmp)/'macro.db', Path(tmp)/'export'
            migrate(source, db)
            migrate(source, db)
            export(db, output)
            for file in source.rglob('*.json'):
                self.assertEqual(file.read_bytes(), (output/file.relative_to(source)).read_bytes())
            with connect(db) as conn:
                self.assertEqual(conn.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
                self.assertFalse(conn.execute('PRAGMA foreign_key_check').fetchall())
                for release_file in (source/'releases').glob('*.json'):
                    vintage = json.loads(release_file.read_text())
                    for sid, ref in vintage['series'].items():
                        self.assertEqual(series(conn, sid, vintage['releaseId']), json.loads((source/ref['path']).read_text()))
                self.assertEqual(conn.execute('SELECT count(*) FROM releases').fetchone()[0], len(list((source/'releases').glob('*.json'))))

    def test_conflict_rolls_back(self):
        from backend.store import migrate, export
        with tempfile.TemporaryDirectory() as tmp:
            db, snapshot = Path(tmp)/'macro.db', Path(tmp)/'snapshot'
            migrate(Path('src/data/macro'), db)
            export(db, snapshot)
            target = next((snapshot/'series').glob('*.json'))
            target.write_text('{}')
            with self.assertRaises(ValueError):
                migrate(snapshot, db)
            export(db, snapshot)
            self.assertNotEqual(target.read_text(), '{}')

    def test_valid_conflict_rolls_back_inserted_objects(self):
        import hashlib
        from backend.store import migrate, export, connect
        with tempfile.TemporaryDirectory() as tmp:
            db, snapshot = Path(tmp)/'macro.db', Path(tmp)/'snapshot'
            migrate(Path('src/data/macro'), db)
            export(db, snapshot)
            chart = json.loads(next((snapshot/'charts').glob('*.json')).read_text())
            chart['version'] += 100
            raw = (json.dumps(chart)+'\n').encode()
            (snapshot/'charts'/(hashlib.sha256(raw).hexdigest()+'.json')).write_bytes(raw)
            target = next((snapshot/'releases').glob('*.json'))
            release = json.loads(target.read_text())
            release['sourceEdition'] += ' conflict'
            target.write_text(json.dumps(release)+'\n')
            with connect(db) as conn:
                before = conn.execute('SELECT count(*) FROM charts').fetchone()[0]
            with self.assertRaisesRegex(ValueError, 'Immutable file conflict'):
                migrate(snapshot, db)
            with connect(db) as conn:
                self.assertEqual(conn.execute('SELECT count(*) FROM charts').fetchone()[0], before)

    def test_revision_keeps_old_vintage_and_rejects_rewind(self):
        import subprocess
        from backend.store import migrate, export, connect, release, series
        with tempfile.TemporaryDirectory() as tmp:
            db, snapshot = Path(tmp)/'macro.db', Path(tmp)/'snapshot'
            migrate(Path('src/data/macro'), db)
            export(db, snapshot)
            with connect(db) as conn:
                old_release = release(conn)
                sid = next(iter(old_release['series']))
                original = series(conn, sid)
            point = dict(original['points'][-1])
            point['value'] = (point['value'] or 0) + 1  # Synthetic revision fixture only.
            point['status'] = 'observed'
            batch = {'releaseId':'test-revision', 'sourceEdition':'test fixture', 'updates':[{'seriesId':sid, 'reason':'Synthetic revision test', 'points':[point]}]}
            batch_file = Path(tmp)/'batch.json'
            batch_file.write_text(json.dumps(batch))
            script = "import fs from 'node:fs'; import {prepareUpdate,writeUpdate} from './scripts/update-macro-data.mjs'; const [root,batch]=process.argv.slice(1);writeUpdate(root,prepareUpdate(root,JSON.parse(fs.readFileSync(batch,'utf8'))));"
            subprocess.run(['node','--input-type=module','-e',script,str(snapshot),str(batch_file)], check=True)
            migrate(snapshot, db)
            with connect(db) as conn:
                self.assertEqual(series(conn, sid, old_release['releaseId']), original)
                self.assertEqual(series(conn, sid)['points'][-1], point)
            with self.assertRaisesRegex(ValueError, 'rewind or fork'):
                migrate(Path('src/data/macro'), db)
            with connect(db) as conn:
                self.assertEqual(release(conn)['releaseId'], 'test-revision')

if __name__ == '__main__':
    unittest.main()
