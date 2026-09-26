import json
import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from backend.store import migrate, release, connect
from backend.app import create_app

class APITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.db = Path(cls.tmp.name)/'macro.db'
        migrate(Path('src/data/macro'), cls.db)
        cls.client = TestClient(create_app(cls.db))

    @classmethod
    def tearDownClass(cls):
        cls.client.close()
        cls.tmp.cleanup()

    def test_vintages_and_points(self):
        for file in Path('src/data/macro/releases').glob('*.json'):
            expected = json.loads(file.read_text())
            rid = expected['releaseId']
            self.assertEqual(self.client.get('/api/releases/'+rid).json(), expected)
            sid, ref = next(iter(expected['series'].items()))
            original = json.loads((Path('src/data/macro')/ref['path']).read_text())
            self.assertEqual(self.client.get('/api/series/'+sid, params={'release_id':rid}).json(), original)
            period = original['points'][0]['period']
            response = self.client.get('/api/series/'+sid+'/observations', params={'release_id':rid,'start':period,'end':period}).json()
            self.assertEqual(response['observations'], [original['points'][0]])
        current = self.client.get('/api/releases/latest').json()
        listing = self.client.get('/api/series').json()
        self.assertEqual(len(listing['series']), len(current['series']))
        cid = next(iter(current['charts']))
        chart = self.client.get('/api/charts/'+cid).json()
        self.assertEqual(chart['definition']['chartId'], cid)

    def test_errors(self):
        self.assertEqual(self.client.get('/api/series/unknown').status_code, 404)
        self.assertEqual(self.client.get('/api/series', params={'release_id':'unknown'}).status_code, 404)
        self.assertEqual(self.client.get('/api/series/unknown/observations?limit=0').status_code, 422)
        self.assertEqual(self.client.get('/api/series/unknown/observations?start=2026&end=2025').status_code, 422)
        with TestClient(create_app(Path(self.tmp.name)/'absent.db')) as client:
            self.assertEqual(client.get('/api/releases/latest').status_code, 503)
