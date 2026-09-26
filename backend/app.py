"""Loopback-only read API. Credentials are never needed by browser clients."""
import json
import os
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, Query
from dotenv import load_dotenv
from backend.store import DEFAULT_DB, ROOT, connect, release, series

load_dotenv(ROOT/'.env')

def create_app(db=None):
    app = FastAPI(title='Guanlan macro data', version='1.0')
    database = Path(db or os.getenv('MACRO_DB_PATH', DEFAULT_DB))

    def query(fn):
        if not database.exists():
            raise HTTPException(503, 'Run npm run data:prepare first')
        try:
            with connect(database, readonly=True) as conn:
                return fn(conn)
        except KeyError as error:
            raise HTTPException(404, str(error)) from error

    @app.get('/api/releases/latest')
    def latest():
        return query(lambda conn: release(conn))

    @app.get('/api/releases/{release_id}')
    def vintage(release_id: str):
        return query(lambda conn: release(conn, release_id))

    @app.get('/api/series')
    def listing(release_id: Optional[str] = None):
        def run(conn):
            selected = release(conn, release_id)
            return {'releaseId': selected['releaseId'], 'series': [json.loads(row[0]) for row in conn.execute('SELECT v.metadata FROM release_series r JOIN series_versions v ON r.version_hash=v.hash WHERE r.release_id=? ORDER BY r.series_id', (selected['releaseId'],))]}
        return query(run)

    @app.get('/api/series/{series_id}')
    def detail(series_id: str, release_id: Optional[str] = None):
        return query(lambda conn: series(conn, series_id, release_id))

    @app.get('/api/series/{series_id}/observations')
    def observations(series_id: str, release_id: Optional[str] = None, start: Optional[str] = None, end: Optional[str] = None, limit: int = Query(10000, ge=1, le=100000), offset: int = Query(0, ge=0)):
        if start and end and start > end:
            raise HTTPException(422, 'start must precede end')
        def run(conn):
            selected = release(conn, release_id)
            points = series(conn, series_id, selected['releaseId'])['points']
            points = [p for p in points if (not start or p['period'] >= start) and (not end or p['period'] <= end)]
            return {'releaseId':selected['releaseId'], 'seriesId':series_id, 'total':len(points), 'offset':offset, 'observations':points[offset:offset+limit]}
        return query(run)

    @app.get('/api/charts/{chart_id}')
    def chart(chart_id: str, release_id: Optional[str] = None):
        def run(conn):
            selected = release(conn, release_id)
            row = conn.execute('SELECT c.definition FROM release_charts r JOIN charts c ON c.hash=r.version_hash WHERE r.release_id=? AND r.chart_id=?', (selected['releaseId'],chart_id)).fetchone()
            if not row:
                raise KeyError('Unknown chart')
            definition = json.loads(row[0])
            ids = dict.fromkeys(sid for panel in definition['panels'] for sid in panel['seriesIds'])
            return {'release':selected, 'definition':definition, 'series':{sid:series(conn,sid,selected['releaseId']) for sid in ids}}
        return query(run)

    return app

app = create_app()
