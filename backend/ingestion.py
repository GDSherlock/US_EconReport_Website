"""Official data ingestion → reviewed mappings → immutable batch → existing importer/export.

Legacy values are retained. Only observations already owned by the same adapter
mapping can receive automatic official revisions. No SQL writes occur here.
"""
import argparse
import calendar
import fcntl
import hashlib
import json
import math
import os
import subprocess
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from backend.providers.clients import Clients, LABELS, URLS, ProviderError, unique
from backend.store import ROOT

MANIFEST = ROOT / 'backend/providers/series-mappings.json'


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def shift(period, frequency, steps):
    if frequency == 'monthly':
        y, m = map(int, period.split('-'))
        value = y * 12 + m - 1 + steps
        return f'{value // 12:04d}-{value % 12 + 1:02d}'
    if frequency == 'quarterly':
        value = int(period[:4]) * 4 + int(period[-1]) - 1 + steps
        return f'{value // 4:04d}-Q{value % 4 + 1}'
    raise ProviderError('Growth transform requires monthly or quarterly frequency')


def period_end(period, frequency):
    if frequency == 'monthly':
        y, m = map(int, period.split('-'))
        return date(y, m, calendar.monthrange(y, m)[1])
    if frequency == 'quarterly':
        y, m = int(period[:4]), int(period[-1]) * 3
        return date(y, m, calendar.monthrange(y, m)[1])
    return date.fromisoformat(period)


def transform(points, mapping):
    points = unique(points)
    index = {p['period']: p for p in points}
    frequency, rule = mapping['frequency'], mapping.get('transform', 'identity')
    out = []
    for p in points:
        operands = [p]
        if rule != 'identity':
            periods = [shift(p['period'], frequency, -(12 if frequency == 'monthly' else 4) if rule == 'yoy' else -1)]
            if rule == 'diff3':
                periods = [shift(p['period'], frequency, -i) for i in (1, 2, 3)]
            if any(period not in index for period in periods):
                continue  # Never bridge a missing period by taking the previous row.
            operands += [index[period] for period in periods]
        if any(v['value'] is None for v in operands):
            value = None
        elif rule == 'identity':
            value = p['value']
        elif rule in ('mom', 'yoy'):
            value = (p['value'] / operands[1]['value'] - 1) * 100 if operands[1]['value'] else None
        elif rule == 'diff':
            value = p['value'] - operands[1]['value']
        elif rule == 'diff3':
            value = (p['value'] - operands[-1]['value']) / 3
        else:
            raise ProviderError('Unknown transform')
        if value is not None:
            value *= mapping.get('scale', 1)
            if not math.isfinite(value):
                raise ProviderError('Non-finite transformed value')
            if 'precision' in mapping:
                value = round(value, mapping['precision'])
        status = 'missing' if value is None else 'provisional' if any(v['status'] == 'provisional' for v in operands) else 'observed'
        out.append({'period': p['period'], 'value': value, 'status': status})
    return out


def build_update(existing, incoming, mapping, source_ref, source):
    old = {p['period']: p for p in existing['points']}
    stats = {'added': 0, 'revised': 0, 'unchanged': 0, 'legacyConflicts': 0, 'quarantined': []}
    points = []
    cutoff = max(old, default='')
    for p in unique(incoming):
        previous = old.get(p['period'])
        if previous:
            equal = previous['value'] == p['value']
            if previous['value'] is not None and p['value'] is not None:
                equal = math.isclose(previous['value'], p['value'], rel_tol=0, abs_tol=10 ** (-mapping.get('precision', 8)) / 2 + 1e-10)
            if equal and previous['status'] == p['status']:
                stats['unchanged'] += 1
                continue
            prior_source = existing['sources'].get(previous['sourceRef'], {})
            owned = prior_source.get('provider') == mapping['provider'] and prior_source.get('mappingId') == mapping['id']
            if source.get('mappingHash'):
                owned = owned and prior_source.get('mappingHash') == source['mappingHash']
            if not owned:
                stats['legacyConflicts'] += 1
                stats['quarantined'].append({'period': p['period'], 'reason': 'legacy-or-other-mapping', 'stored': previous['value'], 'incoming': p['value']})
                continue
            if previous['value'] is not None and p['value'] is None:
                stats['quarantined'].append({'period': p['period'], 'reason': 'official-value-withdrawal', 'stored': previous['value'], 'incoming': None})
                continue
            stats['revised'] += 1
        else:
            if p['period'] <= cutoff:
                stats['quarantined'].append({'period': p['period'], 'reason': 'historical-gap-not-backfilled'})
                continue
            stats['added'] += 1
        points.append({**p, 'sourceRef': source_ref, 'sourcePublishedAt': None})
    if not points:
        return None, stats
    return {'seriesId': mapping['id'], 'reason': f"Official {LABELS.get(mapping['provider'], mapping['provider'])} refresh; revisions restricted to the same versioned mapping; legacy history retained.",
            'sources': {source_ref: source}, 'points': points}, stats


def read_current(root):
    release_id = json.loads((root / 'current.json').read_text())['releaseId']
    release = json.loads((root / 'releases' / (release_id + '.json')).read_text())
    series = {i: json.loads((root / ref['path']).read_text()) for i, ref in release['series'].items()}
    return release, series


def load_mappings(series, providers=None):
    manifest = json.loads(MANIFEST.read_text())
    if manifest['schemaVersion'] != 1:
        raise ProviderError('Unsupported mapping schema')
    mappings = [m for m in manifest['mappings'] if not providers or m['provider'] in providers]
    if len({m['id'] for m in mappings}) != len(mappings):
        raise ProviderError('Duplicate target mapping')
    for m in mappings:
        if m['id'] not in series:
            if 'newSeries' not in m:
                raise ProviderError(f"Missing target series: {m['id']}")
            continue
        expected = m.get('expected', m.get('newSeries', {}))
        if any(series[m['id']].get(k) != v for k, v in expected.items()):
            raise ProviderError(f"Target definition changed: {m['id']}")
    return mappings


def make_batch(root, release_id, start, end, clients, providers=None, audit=None):
    release, all_series = read_current(root)
    mappings = load_mappings(all_series, providers)
    for m in mappings:
        if m['provider'] in ('fred', 'bls', 'bea'):
            clients.key(m['provider'])
    clients.prefetch_bls(mappings, start, end)
    batch = {'releaseId': release_id, 'sourceEdition': end.isoformat(), 'expectedParentReleaseId': release['releaseId'],
             'updates': [], 'newSeries': [], 'chartDefinitions': []}
    report = {} if audit is None else audit
    report.update({'releaseId': release_id, 'parentReleaseId': release['releaseId'], 'asOf': end.isoformat(),
                   'requestedStart': start.isoformat(), 'series': [], 'status': 'prepared'})
    for m in mappings:
        raw = clients.fetch(m, start, end)
        if not raw or not any(p['value'] is not None for p in raw):
            raise ProviderError(f"No usable observations: {m['id']}")
        transformed = transform(raw, m)
        incoming = [p for p in transformed if period_end(p['period'], m['frequency']) <= end or (
            m['frequency'] == 'monthly' and p['period'] == end.isoformat()[:7] and p['status'] == 'provisional')]
        latest_valid = max((period_end(p['period'], m['frequency']) for p in transformed if p['value'] is not None and period_end(p['period'], m['frequency']) <= end), default=None)
        if m.get('maxAgeDays') and (latest_valid is None or (end - latest_valid).days > m['maxAgeDays']):
            raise ProviderError(f"Stale official publication: {m['id']}")
        if not incoming:
            raise ProviderError(f"No completed observations: {m['id']}")
        # A caller may not create a discontinuity by requesting only very recent data.
        existing = all_series.get(m['id'])
        if existing and start > period_end(existing['points'][-1]['period'], m['frequency']):
            raise ProviderError(f"Start date omits existing overlap: {m['id']}")
        mapping_hash = digest(m)
        source = {'label': LABELS[m['provider']], 'provider': m['provider'], 'mappingId': m['id'],
                  'mappingHash': mapping_hash, 'locator': json.dumps({k: m[k] for k in ('series', 'table', 'line', 'dataset', 'field', 'sheet', 'file', 'sector', 'transform', 'scale') if k in m}, sort_keys=True),
                  'retrievedAt': datetime.now(timezone.utc).date().isoformat(), 'url': URLS[m['provider']],
                  'fileSha256': digest(raw)}
        source.update(getattr(clients, 'provenance', {}).get(m['id'], {}))
        source_ref = 'api-' + digest({'release': release_id, 'mapping': mapping_hash, 'source': source})[:24]
        if existing:
            update, stats = build_update(existing, incoming, m, source_ref, source)
            if update:
                batch['updates'].append(update)
        else:
            s = {**m['newSeries'], 'sources': {source_ref: source}, 'points': [{**p, 'sourceRef': source_ref, 'sourcePublishedAt': None} for p in incoming]}
            batch['newSeries'].append(s)
            stats = {'added': len(incoming), 'revised': 0, 'unchanged': 0, 'legacyConflicts': 0, 'quarantined': []}
        report['series'].append({'id': m['id'], 'provider': m['provider'], 'mappingHash': mapping_hash,
                                 'latestFetched': transformed[-1]['period'], 'latestEligible': incoming[-1]['period'],
                                 'deferredPoints': len(transformed) - len(incoming), 'sourceUrl': source['url'],
                                 'ageDays': (end - latest_valid).days if latest_valid else None, 'inputPoints': len(raw), **stats})
    # Daily official SOFR is a separate panel; never infer the old weekly sampling rule.
    if any(s['seriesId'] == 'sofr-daily-official' for s in batch['newSeries']):
        chart = json.loads((root / release['charts']['sofr-ois']['path']).read_text())
        chart['version'] += 1
        chart['panels'].insert(0, {'title': 'SOFR（NY Fed 日度）', 'seriesIds': ['sofr-daily-official'], 'unit': '%', 'type': 'line', 'derive': None})
        chart['note'] += ' 官方日度SOFR独立展示；原周度SOFR与OIS保留历史口径，暂停自动更新。'
        batch['chartDefinitions'].append(chart)
    # New frequencies/definitions use separate panels; legacy series remain intact.
    for m in mappings:
        if m.get('chartPanel') and any(s['seriesId'] == m['id'] for s in batch['newSeries']):
            spec = m['chartPanel']
            chart = json.loads((root / release['charts'][spec['chartId']]['path']).read_text())
            chart['version'] += 1
            chart['panels'].append(spec['panel'])
            chart['note'] += ' ' + spec['note']
            batch['chartDefinitions'].append(chart)
    report['totals'] = {key: sum(s[key] for s in report['series']) for key in ('added', 'revised', 'unchanged', 'legacyConflicts')}
    report['totals']['quarantined'] = sum(len(s['quarantined']) for s in report['series'])
    return batch, report


def run_updater(root, batch_path, apply=False):
    environment = {k: v for k, v in os.environ.items() if not k.endswith('_API_KEY')}
    result = subprocess.run(['node', str(ROOT/'scripts/update-macro-data.mjs'), '--batch', str(batch_path), '--apply' if apply else '--dry-run'],
                            env={**environment, 'MACRO_DATA_ROOT': str(root)}, cwd=ROOT, capture_output=True, text=True)
    if result.returncode:
        # The validated batch contains no request/response secrets. Still avoid raw subprocess output.
        raise ProviderError('Batch validation/apply failed; run the updater against the saved batch for diagnostics')
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--apply', action='store_true', help='Preflight, then publish and sync SQLite/export')
    mode.add_argument('--dry-run', action='store_true', help='Fetch and validate; do not publish (default)')
    parser.add_argument('--providers', nargs='+', choices=list(URLS), help='Default: all configured providers')
    parser.add_argument('--start', type=date.fromisoformat, help='Default: January 1, three calendar years ago')
    parser.add_argument('--as-of', type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument('--release-id')
    parser.add_argument('--output', type=Path, help='Audit output directory (default: private temp directory)')
    args = parser.parse_args()
    if args.as_of > datetime.now(timezone.utc).date():
        parser.error('--as-of cannot be in the future')
    start = args.start or date(args.as_of.year - 3, 1, 1)
    if start > args.as_of:
        parser.error('--start must not follow --as-of')
    load_dotenv(ROOT / '.env')
    output = args.output or Path(tempfile.mkdtemp(prefix='guanlan-ingestion-'))
    output.mkdir(parents=True, exist_ok=True)
    root = ROOT / 'src/data/macro'
    release_id = args.release_id or 'official-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f')
    (ROOT / 'var').mkdir(exist_ok=True)
    with (ROOT / 'var/ingestion.lock').open('w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit('Another ingestion run holds the lock') from None
        clients = Clients()
        report = {'status': 'failed', 'releaseId': release_id}
        try:
            batch, report = make_batch(root, release_id, start, args.as_of, clients, args.providers, audit=report)
            batch_path = output / 'batch.json'
            batch_path.write_text(json.dumps(batch, ensure_ascii=False, indent=2) + '\n')
            (output/'preflight.json').write_text(run_updater(root, batch_path))
            if not (batch['updates'] or batch['newSeries'] or batch['chartDefinitions']):
                report['status'] = 'no-op'
            else:
                report['status'] = 'dry-run'
                if args.apply:
                    run_updater(root, batch_path, apply=True)
                    report['status'] = 'applied'
        except (ProviderError, KeyError, ValueError, TypeError, OSError) as error:
            report['status'] = 'failed'
            report['error'] = str(error) if isinstance(error, ProviderError) else 'Invalid provider data or local IO failure: ' + type(error).__name__
        finally:
            report['httpRequests'] = clients.transport.http_trace
            report['fetchDiagnostics'] = clients.diagnostics
            report['candidateReleaseId'] = release_id
            report['releaseId'] = release_id if report['status'] == 'applied' else None
            report['validation'] = 'failed' if report['status'] == 'failed' else 'passed'
            report['seriesCount'] = len(report.get('series', []))
            clients.transport.close()
            (output/'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps({'status': report['status'], 'releaseId': report['releaseId'], 'output': str(output),
                          'totals': report.get('totals'), 'error': report.get('error')}, ensure_ascii=False))
        if report['status'] == 'failed':
            raise SystemExit(1)


if __name__ == '__main__':
    main()
