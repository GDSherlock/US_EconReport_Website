"""Official data clients. Response/request bodies containing credentials are never logged."""
import csv
import io
import math
import os
import re
import time
import xml.etree.ElementTree as ET
from datetime import date
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx


class ProviderError(RuntimeError):
    pass


URLS = {
    'fred': 'https://api.stlouisfed.org/fred/',
    'bls': 'https://api.bls.gov/publicAPI/v2/timeseries/data/',
    'bea': 'https://apps.bea.gov/api/data/',
    'nyfed': 'https://markets.newyorkfed.org/api/rates/secured/sofr/search.json',
    'treasury': 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml',
    'bundesbank': 'https://api.statistiken.bundesbank.de/rest/data/BBSSY/',
}
LABELS = {'fred': 'FRED', 'bls': 'BLS', 'bea': 'BEA', 'nyfed': 'NY Fed', 'treasury': 'U.S. Treasury',
          'bundesbank': 'Deutsche Bundesbank'}


PUBLICATION_URLS = {
    'ism': 'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/',
    'nyfed-sce': 'https://www.newyorkfed.org/medialibrary/interactives/sce/sce/downloads/data/frbny-sce-data.xlsx',
    'nyfed-gscpi': 'https://www.newyorkfed.org/medialibrary/research/interactives/data/gscpi/gscpi_interactive_data.csv',
    'michigan': 'https://www.sca.isr.umich.edu/',
    'cboe': 'https://cdn-api.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv',
    'chicagofed': 'https://api.data.chicagofed.org/CARTS/',
}
PROVIDER_LABELS = {'ism': 'ISM', 'nyfed-sce': 'Survey of Consumer Expectations, New York Fed',
                   'nyfed-gscpi': 'NY Fed', 'michigan': 'University of Michigan', 'cboe': 'Cboe', 'chicagofed': 'Chicago Fed'}
URLS.update(PUBLICATION_URLS)
LABELS.update(PROVIDER_LABELS)

class Transport:
    def __init__(self, client=None, delay=0.6, retries=3):
        self.client = client or httpx.Client(timeout=40, follow_redirects=False,
                                            headers={'User-Agent': 'Guanlan/1.0 (macro research data updater)'})
        self.owns_client = client is None
        self.delay, self.retries = delay, retries
        self.http_trace = []

    def close(self):
        if self.owns_client:
            self.client.close()

    def request(self, provider, method, url, **kwargs):
        # Only the explicitly configured official service receives its credential.
        if not url.startswith(URLS[provider]):
            raise ProviderError(f'{provider}: unexpected endpoint')
        for attempt in range(self.retries):
            time.sleep(self.delay)
            try:
                response = self.client.request(method, url, **kwargs)
            except httpx.HTTPError:
                if attempt + 1 == self.retries:
                    raise ProviderError(f'{provider}: transport failed after retries') from None
                time.sleep(2 ** attempt)
                continue
            if response.status_code == 200:
                return response
            if response.status_code not in (429, 500, 502, 503, 504) or attempt + 1 == self.retries:
                raise ProviderError(f'{provider}: HTTP {response.status_code}')
            retry = response.headers.get('Retry-After', '')
            time.sleep(min(30, int(retry)) if retry.isdigit() else 2 ** attempt)
        raise ProviderError(f'{provider}: exhausted retries')

    def json(self, provider, method, url, **kwargs):
        response = self.request(provider, method, url, **kwargs)
        try:
            return response.json()
        except ValueError:
            raise ProviderError(f'{provider}: invalid JSON') from None

    def public_ism(self, url):
        """Fetch public ISM HTML only; inspect every redirect before requesting it."""
        headers = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
                   'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                   'Accept-Language': 'en-US,en;q=0.9'}
        def safe(target):
            parts = urlsplit(target)
            return (parts.scheme == 'https' and parts.hostname in ('www.ismworld.org', 'ismworld.org')
                    and parts.username is None and parts.password is None
                    and parts.port is None and parts.path.startswith('/supply-management-news-and-reports/')
                    and not re.search(r'login|sso|auth', target, re.I))
        def clean(target):
            parts = urlsplit(target)
            return urlunsplit((parts.scheme, parts.hostname or '', parts.path, '', ''))
        current = url
        for _ in range(4):
            if not safe(current): raise ProviderError('ism: non-public URL rejected before request')
            try: response = self.client.request('GET', current, headers=headers, follow_redirects=False)
            except httpx.HTTPError: raise ProviderError('ism: public page transport failed') from None
            location = response.headers.get('Location')
            destination = urljoin(current, location) if location else None
            self.http_trace.append({'requested_url': clean(current), 'status_code': response.status_code,
                                    'Location': clean(destination) if destination else None,
                                    'final_url': clean(str(response.url))})
            if not safe(str(response.url)): raise ProviderError('ism: non-public final URL blocked')
            if response.status_code == 200: return response
            if response.status_code in (301, 302, 303, 307, 308) and destination:
                if not safe(destination): raise ProviderError('ism: redirect to non-public/authentication URL blocked')
                current = destination
                continue
            raise ProviderError(f'ism: HTTP {response.status_code}')
        raise ProviderError('ism: too many public redirects')


def number(value):
    if value is None or str(value).strip() in ('', '.', '-', '--', '---', '(NA)', '(D)', '(L)', 'NA', 'N/A'):
        return None
    try:
        result = float(str(value).replace(',', '').strip())
    except (ValueError, TypeError):
        raise ProviderError('Invalid numeric observation') from None
    if not math.isfinite(result):
        raise ProviderError('Non-finite observation')
    return result


def point(period, value, provisional=False):
    value = number(value)
    return {'period': period, 'value': value, 'status': 'missing' if value is None else 'provisional' if provisional else 'observed'}


def unique(points):
    result = {}
    for p in points:
        if p['period'] in result and result[p['period']] != p:
            raise ProviderError('Conflicting duplicate period')
        result[p['period']] = p
    return sorted(result.values(), key=lambda p: p['period'])


def parse_bls(payload, series_id):
    if payload.get('status') != 'REQUEST_SUCCEEDED':
        raise ProviderError('bls: request not successful')
    results = payload.get('Results', {})
    if isinstance(results, list):
        results = results[0] if results else {}
    matches = [s for s in results.get('series', []) if s.get('seriesID') == series_id]
    if len(matches) != 1 or not matches[0].get('data'):
        raise ProviderError('bls: requested series missing/empty')
    points = []
    for row in matches[0]['data']:
        period = row.get('period', '')
        if period == 'M13':  # Annual averages must never become a thirteenth month.
            continue
        if not re.fullmatch(r'M(0[1-9]|1[0-2])', period):
            raise ProviderError('bls: unexpected frequency')
        notes = row.get('footnotes') or []
        provisional = any(str(n.get('code', '')).upper() == 'P' or 'preliminary' in str(n.get('text', '')).lower() for n in notes if isinstance(n, dict))
        points.append(point(f"{int(row['year']):04d}-{period[1:]}", row['value'], provisional))
    return unique(points)


def bea_results(payload):
    body = payload.get('BEAAPI', {})
    results = body.get('Results', {})
    if isinstance(results, list):
        results = results[0] if len(results) == 1 else {}
    if body.get('Error') or results.get('Error') or not results.get('Data'):
        raise ProviderError('bea: API error or empty result')
    return results


def parse_bea(payload, mapping):
    rows = [r for r in bea_results(payload)['Data'] if str(r.get('LineNumber')) == str(mapping['line'])]
    if not rows:
        raise ProviderError('bea: requested line absent')
    points = []
    for row in rows:
        for key, expected in mapping.get('beaMetadata', {}).items():
            if str(row.get(key)) != str(expected):
                raise ProviderError(f"bea: metadata changed for {mapping.get('id', 'line')}: {key}")
        raw = row['TimePeriod']
        if re.fullmatch(r'\d{4}Q[1-4]', raw):
            period = raw[:4] + '-' + raw[4:]
        elif re.fullmatch(r'\d{4}M(0[1-9]|1[0-2])', raw):
            period = raw[:4] + '-' + raw[5:]
        else:
            raise ProviderError('bea: unexpected period')
        points.append(point(period, row['DataValue']))
    return unique(points)


def parse_nyfed(payload):
    rows = payload.get('refRates')
    if not isinstance(rows, list) or not rows:
        raise ProviderError('nyfed: empty/malformed SOFR result')
    points = []
    for row in rows:
        if row.get('type') != 'SOFR':
            raise ProviderError('nyfed: unexpected rate type')
        period = date.fromisoformat(row['effectiveDate']).isoformat()
        # revisionIndicator describes a revision, not provisional status.
        points.append(point(period, row['percentRate']))
    return unique(points)


def parse_treasury(xml, field):
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        raise ProviderError('treasury: invalid XML') from None
    rows = root.findall('.//{http://schemas.microsoft.com/ado/2007/08/dataservices/metadata}properties')
    if not rows:
        raise ProviderError('treasury: empty yield curve')
    points = []
    for row in rows:
        values = {e.tag.split('}')[-1]: e.text for e in row}
        if field not in values:
            raise ProviderError(f'treasury: missing field {field}')
        period = date.fromisoformat(values['NEW_DATE'][:10]).isoformat()
        points.append(point(period, values[field]))
    return unique(points)


def parse_bundesbank(text, series_key):
    """Read the Bundesbank's semicolon SDMX CSV with its identity and unit intact."""
    reader = csv.DictReader(io.StringIO(text.lstrip('\ufeff')), delimiter=';')
    required = {'BBK_ID', 'BBK_STD_FREQ', 'BBK_UNIT', 'BBK_UNIT_MULT', 'TIME_PERIOD', 'OBS_VALUE'}
    if not reader.fieldnames or not required <= set(reader.fieldnames) or len(reader.fieldnames) != len(set(reader.fieldnames)):
        raise ProviderError('bundesbank: CSV schema changed')
    points = []
    for row in reader:
        if None in row or any(row.get(k) is None for k in required):
            raise ProviderError('bundesbank: CSV row width changed')
        if row['BBK_ID'] != 'BBSSY.' + series_key or row['BBK_STD_FREQ'] != 'D' or row['BBK_UNIT'] != 'PROZENT' or row['BBK_UNIT_MULT'] != '0':
            raise ProviderError('bundesbank: series identity or unit changed')
        try:
            period = date.fromisoformat(row['TIME_PERIOD']).isoformat()
        except ValueError:
            raise ProviderError('bundesbank: invalid observation date') from None
        points.append(point(period, row['OBS_VALUE']))
    if not points:
        raise ProviderError('bundesbank: empty series')
    return unique(points)


class Clients:
    """Caches within one run; requests BLS series in batches and BEA tables once."""
    def __init__(self, transport=None):
        self.transport = transport or Transport()
        self.cache = {}
        self.provenance = {}
        self.diagnostics = []

    def key(self, provider):
        value = os.getenv(provider.upper() + '_API_KEY', '').strip()
        if not value:
            raise ProviderError(f'{provider}: missing backend API key')
        return value

    def prefetch_bls(self, mappings, start, end):
        ids = sorted({m['series'] for m in mappings if m['provider'] == 'bls'})
        for first_year in range(start.year, end.year + 1, 20):
            last_year = min(first_year + 19, end.year)
            for offset in range(0, len(ids), 50):
                batch = ids[offset:offset + 50]
                payload = self.transport.json('bls', 'POST', URLS['bls'], json={
                    'seriesid': batch, 'startyear': str(first_year), 'endyear': str(last_year),
                    'registrationkey': self.key('bls'),
                })
                for sid in batch:
                    self.cache.setdefault(('bls', sid), []).extend(parse_bls(payload, sid))

    def fetch(self, mapping, start, end):
        provider = mapping['provider']
        if provider in PUBLICATION_URLS:
            from .publications import fetch_publication
            return fetch_publication(self, mapping, start, end)
        if provider == 'fred':
            params = {'series_id': mapping['series'], 'api_key': self.key('fred'), 'file_type': 'json'}
            meta = self.transport.json('fred', 'GET', URLS['fred'] + 'series', params=params)
            rows = meta.get('seriess', [])
            if len(rows) != 1 or any(rows[0].get(k) != v for k, v in mapping['fredMetadata'].items()):
                raise ProviderError(f"fred: metadata mismatch for {mapping['id']}")
            points, offset = [], 0
            while True:
                payload = self.transport.json('fred', 'GET', URLS['fred'] + 'series/observations', params={
                    **params, 'observation_start': start.isoformat(), 'observation_end': end.isoformat(),
                    'limit': 100000, 'offset': offset, 'sort_order': 'asc',
                })
                if 'observations' not in payload or payload.get('error_code'):
                    raise ProviderError('fred: invalid observation response')
                rows = payload['observations']
                points.extend(point(date.fromisoformat(r['date']).isoformat(), r['value']) for r in rows)
                offset += len(rows)
                if offset >= int(payload.get('count', offset)):
                    return unique(points)
                if not rows:
                    raise ProviderError('fred: incomplete pagination')
        if provider == 'bls':
            return unique(self.cache[('bls', mapping['series'])])
        if provider == 'bea':
            cache_key = ('bea', mapping['table'], mapping['beaFrequency'])
            if cache_key not in self.cache:
                self.cache[cache_key] = self.transport.json('bea', 'GET', URLS['bea'], params={
                    'UserID': self.key('bea'), 'method': 'GetData', 'datasetname': 'NIPA',
                    'TableName': mapping['table'], 'Frequency': mapping['beaFrequency'],
                    'Year': ','.join(str(y) for y in range(start.year, end.year + 1)), 'ResultFormat': 'JSON',
                })
            return parse_bea(self.cache[cache_key], mapping)
        if provider == 'nyfed':
            return parse_nyfed(self.transport.json('nyfed', 'GET', URLS['nyfed'], params={'startDate': start.isoformat(), 'endDate': end.isoformat()}))
        if provider == 'treasury':
            points = []
            for year in range(start.year, end.year + 1):
                cache_key = ('treasury', mapping['dataset'], year)
                if cache_key not in self.cache:
                    self.cache[cache_key] = self.transport.request('treasury', 'GET', URLS['treasury'], params={'data': mapping['dataset'], 'field_tdr_date_value': str(year)}).text
                points.extend(parse_treasury(self.cache[cache_key], mapping['field']))
            return unique(points)
        if provider == 'bundesbank':
            key = mapping['series']
            if not re.fullmatch(r'D\.REN\.EUR\.A\d{3}\.000000WT\d{4}\.A', key):
                raise ProviderError('bundesbank: invalid series key')
            payload = self.transport.request('bundesbank', 'GET', URLS['bundesbank'] + key,
                                             params={'startPeriod': start.isoformat(), 'endPeriod': end.isoformat()},
                                             headers={'Accept': 'text/csv'})
            return parse_bundesbank(payload.text, key)
        raise ProviderError('Unknown provider')
