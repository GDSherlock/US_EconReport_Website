"""Public official publications. Native calendars and source precision are retained."""
import csv
import hashlib
import io
import re
import posixpath
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from html.parser import HTMLParser
from zipfile import ZipFile, BadZipFile
from urllib.parse import urljoin, urlsplit

from .clients import ProviderError, point, unique

from .clients import PUBLICATION_URLS as ENDPOINTS

MONTHS = {v.lower(): i for i, v in enumerate(('January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'), 1)}


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.parts, self.headings, self.links = [], [], []
        self.skip, self.heading = 0, False
        self.feed(html)
        self.text = re.sub(r'\s+', ' ', ' '.join(self.parts)).strip()

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'): self.skip += 1
        if tag == 'h1': self.heading = True
        if tag == 'a': self.links.append(dict(attrs).get('href', ''))

    def handle_endtag(self, tag):
        if tag in ('script', 'style'): self.skip = max(0, self.skip - 1)
        if tag == 'h1': self.heading = False

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)
            if self.heading: self.headings.append(data)


def csv_rows(text, required):
    reader = csv.DictReader(io.StringIO(text.lstrip('\ufeff')))
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames) or not set(required) <= set(reader.fieldnames):
        raise ProviderError('Publication CSV header changed')
    rows = list(reader)
    if any(None in row for row in rows): raise ProviderError('Publication CSV row width changed')
    return reader.fieldnames, rows


def parse_michigan(text, field, homepage):
    _, rows = csv_rows(text, ['Month', 'YYYY', field])
    edition = re.search(r'\b(Preliminary|Final) Results for (\w+) (\d{4})\b', Page(homepage).text)
    if not edition or edition[2].lower() not in MONTHS: raise ProviderError('michigan: release status missing')
    latest = f'{edition[3]}-{MONTHS[edition[2].lower()]:02d}'
    points = []
    for r in rows:
        if not any(r.values()): continue
        if r['Month'].lower() not in MONTHS or not re.fullmatch(r'\d{4}', r['YYYY']): raise ProviderError('michigan: invalid month')
        period = f"{r['YYYY']}-{MONTHS[r['Month'].lower()]:02d}"
        if period > latest: raise ProviderError('michigan: CSV ahead of release metadata')
        points.append(point(period, r[field], period == latest and edition[1] == 'Preliminary'))
    return unique(points)


def parse_gscpi(text, end):
    fields, rows = csv_rows(text, ['Date'])
    try:
        vintages = [(datetime.strptime(f, '%b-%y').date(), f) for f in fields[1:]]
        available = [v for v in vintages if v[0] <= end]
        if not available: raise ProviderError('gscpi: no vintage available as of requested date')
        _, field = max(available)
        points = [point(datetime.strptime(r['Date'], '%d-%b-%Y').strftime('%Y-%m'), None if r[field] == '#N/A' else r[field]) for r in rows if r['Date']]
    except (ValueError, TypeError): raise ProviderError('gscpi: date/vintage schema changed') from None
    return unique(points), field


def xlsx_rows(raw, sheet):
    """Read literal cells only; no macros, formulas, external links or new dependency."""
    ns = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    try:
        with ZipFile(io.BytesIO(raw)) as z:
            if sum(f.file_size for f in z.infolist()) > 40_000_000: raise ProviderError('Workbook too large')
            workbook = ET.fromstring(z.read('xl/workbook.xml'))
            if workbook.find('x:workbookPr', ns) is not None and workbook.find('x:workbookPr', ns).get('date1904') in ('1', 'true'):
                raise ProviderError('Unexpected workbook epoch')
            sheets = [s for s in workbook.findall('x:sheets/x:sheet', ns) if s.get('name') == sheet]
            if len(sheets) != 1: raise ProviderError('Publication worksheet changed')
            rels = {r.get('Id'): r for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
            rel = rels[sheets[0].get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')]
            target = posixpath.normpath(posixpath.join('xl', rel.get('Target', '')))
            if not target.startswith('xl/') or rel.get('TargetMode') == 'External': raise ProviderError('Invalid worksheet target')
            strings = [''.join(t.itertext()) for t in ET.fromstring(z.read('xl/sharedStrings.xml'))] if 'xl/sharedStrings.xml' in z.namelist() else []
            rows = []
            for row in ET.fromstring(z.read(target)).findall('x:sheetData/x:row', ns):
                values = {}
                for c in row:
                    col = re.sub(r'\d', '', c.get('r', ''))
                    if c.find('x:f', ns) is not None: raise ProviderError('Formula cells are not official literal observations')
                    v = c.findtext('x:v', default='', namespaces=ns)
                    if c.get('t') == 's': v = strings[int(v)]
                    elif c.get('t') == 'inlineStr': v = ''.join(c.find('x:is', ns).itertext())
                    values[col] = v
                rows.append(values)
            return rows
    except (BadZipFile, ET.ParseError, KeyError, IndexError, ValueError):
        raise ProviderError('Invalid official workbook') from None


def parse_sce(raw, sheet, header):
    rows = xlsx_rows(raw, sheet)
    headers = [(i, col) for i, row in enumerate(rows) for col, val in row.items() if val == header]
    if len(headers) != 1: raise ProviderError('sce: exact median header missing/ambiguous')
    index, col = headers[0]
    points = []
    for r in rows[index + 1:]:
        period = r.get('A', '')
        if not period: continue
        if not re.fullmatch(r'\d{4}(0[1-9]|1[0-2])', period): raise ProviderError('sce: invalid observation month')
        points.append(point(period[:4] + '-' + period[4:], r.get(col)))
    return unique(points)


def parse_daily_csv(text, provider):
    if provider == 'cboe':
        fields, rows = csv_rows(text, ['DATE', 'OPEN', 'HIGH', 'LOW', 'CLOSE'])
        date_field, field = 'DATE', 'CLOSE'
    else:
        fields, rows = csv_rows(text, ['Date', 'Weekly Index of Retail Trade', 'MRTS & MARTS', 'Projection for MARTS'])
        date_field, field = 'Date', 'Weekly Index of Retail Trade'
    points = []
    for r in rows:
        if not any(r.values()): continue
        try: period = datetime.strptime(r[date_field], '%m/%d/%Y').date()
        except (ValueError, TypeError): raise ProviderError('Publication date schema changed') from None
        # CARTS uses four observations per month. Preserve these labels, not ISO weeks.
        if provider == 'chicagofed' and period.day not in (7, 14, 21, 28): raise ProviderError('CARTS native calendar changed')
        points.append(point(period.isoformat(), r[field]))
    return unique(points)


def parse_ism_evidence(text, sector):
    """Only a headline with its own month/year and explicit PMI value is acceptable."""
    label = 'Manufacturing' if sector == 'pmi' else 'Services'
    month = '(' + '|'.join(MONTHS) + ')'
    # Negative prefix prevents Services/Non-Manufacturing paragraphs matching Manufacturing.
    # The official release puts the value and its dated report title in adjacent headings.
    # Accept that exact pair as well as a single-line heading, but no free-form body prose.
    pattern = rf'(?<![\w-]){label}\s+PMI\s*(?:\^\{{®\}}|®|™)?\s*(?:at|:)\s*(\d{{1,2}}(?:\.\d+)?|100(?:\.0+)?)\s*%[^\w]{{0,20}}{month}\s+(\d{{4}})(?:\s+ISM\s*(?:\^\{{®\}}|®)?\s*{label}\s+PMI\s*(?:\^\{{®\}}|®)?)?'
    hits = re.findall(pattern, text, re.I)
    values = {(f'{y}-{MONTHS[m.lower()]:02d}', float(v)) for v, m, y in hits}
    if len(values) != 1: raise ProviderError('ism: headline evidence missing/ambiguous')
    period, value = values.pop()
    return [point(period, value)]


class ISMHtml(HTMLParser):
    """Keep only report links and the first table under each At a Glance heading."""
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.links, self.headings, self.glance_tables = [], [], []
        self.sector, self.heading, self.anchor = None, None, None
        self.glance, self.section, self.table, self.row, self.cell = None, [], None, None, None
        self.skip = 0
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'): self.skip += 1
        if self.skip: return
        if re.fullmatch(r'h[1-6]', tag): self.heading = [tag, []]
        elif tag == 'a': self.anchor = [dict(attrs).get('href', ''), []]
        elif tag == 'table' and self.glance is not None and self.table is None:
            self.table = []
        elif tag == 'tr' and self.table is not None: self.row = []
        elif tag in ('td', 'th') and self.row is not None: self.cell = []

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip: return
        if self.heading and tag == self.heading[0]:
            title = ' '.join(self.heading[1]).strip()
            self.headings.append((tag, title))
            sector = re.search(r'\b(Manufacturing|Services)\s+PMI\b', title, re.I)
            if sector: self.sector = 'pmi' if sector[1].lower() == 'manufacturing' else 'services'
            if 'at a glance' in title.lower(): self.glance, self.section = title, []
            self.heading = None
        elif tag == 'a' and self.anchor:
            if re.sub(r'\s+', ' ', ' '.join(self.anchor[1])).strip().lower() == 'view report':
                self.links.append((self.sector, self.anchor[0]))
            self.anchor = None
        elif tag in ('td', 'th') and self.cell is not None:
            self.row.append(re.sub(r'\s+', ' ', ' '.join(self.cell)).strip())
            self.cell = None
        elif tag == 'tr' and self.row is not None:
            if self.row: self.table.append(self.row)
            self.row = None
        elif tag == 'table' and self.table is not None:
            self.glance_tables.append((self.glance, ' '.join(self.section), self.table))
            self.glance, self.section, self.table = None, [], None

    def handle_data(self, data):
        if self.skip: return
        if self.heading is not None: self.heading[1].append(data)
        if self.anchor is not None: self.anchor[1].append(data)
        if self.cell is not None: self.cell.append(data)
        elif self.glance is not None and self.table is None: self.section.append(data)


def discover_ism_report(html, base, sector):
    page = ISMHtml(html)
    links = set()
    for owner, href in page.links:
        url = urljoin(base, href)
        parsed = urlsplit(url)
        if owner == sector and parsed.scheme == 'https' and parsed.netloc == urlsplit(base).netloc and not parsed.query and not parsed.fragment and re.fullmatch(rf'{re.escape(urlsplit(base).path)}{sector}/[a-z]+/', parsed.path):
            links.add(url)
    if len(links) != 1: raise ProviderError('ism: current View Report link missing/ambiguous')
    return links.pop()


def parse_ism_glance(html, sector):
    page = ISMHtml(html)
    label = 'Manufacturing' if sector == 'pmi' else 'Services'
    title_dates = set()
    for tag, heading in page.headings:
        if tag != 'h1' or not re.search(rf'\bISM\s*(?:®)?\s*{label}\s+PMI\b', heading, re.I): continue
        match = re.search(r'\b(' + '|'.join(MONTHS) + r')\s+(\d{4})\b', heading, re.I)
        if match: title_dates.add(f'{match[2]}-{MONTHS[match[1].lower()]:02d}')
    tables = [(heading, section, rows) for heading, section, rows in page.glance_tables if re.search(rf'\b{label}\b', heading, re.I)]
    if len(title_dates) != 1 or len(tables) != 1: raise ProviderError('ism: report title or At a Glance table missing/ambiguous')
    _, section, rows = tables[0]
    dates = {f'{y}-{MONTHS[m.lower()]:02d}' for m, y in re.findall(r'\b(' + '|'.join(MONTHS) + r')\s+(\d{4})\b', section, re.I)}
    period = next(iter(title_dates))
    current_month = list(MONTHS)[int(period[-2:]) - 1]
    if dates and period not in dates: raise ProviderError('ism: At a Glance period differs from report title')
    if not dates and not re.search(rf'\b{current_month[:3]}(?:{current_month[3:]})?\b', ' '.join(' '.join(row) for row in rows[:3]), re.I):
        raise ProviderError('ism: At a Glance current-month column missing')
    values = [r[1] for r in rows if len(r) >= 2 and re.fullmatch(rf'{label}\s+PMI\s*®?', r[0], re.I)]
    if len(values) != 1 or not re.fullmatch(r'\d{1,2}(?:\.\d+)?|100(?:\.0+)?', values[0]): raise ProviderError('ism: At a Glance PMI row missing/ambiguous')
    return [point(period, values[0])]


def parse_ism_article(html, url, sector):
    label = 'Manufacturing' if sector == 'pmi' else 'Services'
    match = re.search(r'/ism-pmi-reports-roundup-([a-z]+)-(\d{4})-' + label.lower() + r'/?$', url)
    if not match or match[1] not in MONTHS: raise ProviderError('ism: article URL lacks sector/month/year')
    period = f'{match[2]}-{MONTHS[match[1]]:02d}'
    page = Page(html)
    if not any(re.search(rf'ISM\s*®?\s*PMI\s*®?\s*Reports Roundup:\s*{match[1]}\s+{label}\b', h, re.I) for h in page.headings):
        raise ProviderError('ism: article heading mismatch')
    patterns = [rf'{label}\s+PMI\s*®?\s+of\s+(\d{{1,2}}(?:\.\d+)?|100)\s+percent']
    if sector == 'pmi': patterns.append(r'composite reading of\s+(\d{1,2}(?:\.\d+)?|100)\s+percent')
    values = {float(v) for pattern in patterns for v in re.findall(pattern, page.text, re.I)}
    if len(values) != 1: raise ProviderError('ism: article PMI evidence missing/ambiguous')
    return [point(period, values.pop())]


def blocked_page(html):
    return any(x in html.lower() for x in ('recaptcha', 'access denied', 'verify you are human', 'captcha challenge'))


def fetch_ism(clients, mapping, start, end):
    base = ENDPOINTS['ism']
    sector = mapping['sector']
    month = end.replace(day=1) - timedelta(days=1)
    candidates = [month, month.replace(day=1) - timedelta(days=1)]
    attempted, failures = set(), []
    def try_page(url, article=False):
        if url in attempted: return None
        attempted.add(url)
        try:
            response = clients.transport.public_ism(url)
            html = response.content.decode('utf-8-sig')
            if len(response.content) > 8_000_000 or blocked_page(html): raise ProviderError('ism: non-public/challenge content')
            points = parse_ism_article(html, url, sector) if article else parse_ism_glance(html, sector)
            if not points or not start.isoformat()[:7] <= points[0]['period'] <= end.isoformat()[:7]:
                raise ProviderError('ism: report period outside requested window')
            clients.provenance[mapping['id']] = {'url': str(response.url), 'fileSha256': hashlib.sha256(response.content).hexdigest(),
                                                  'extraction': 'at-a-glance' if not article else 'official-article'}
            return points
        except ProviderError as error:
            failures.append(str(error))
            clients.diagnostics.append({'source': url, 'result': str(error)})
            return None
    def discover(index):
        try:
            response = clients.transport.public_ism(index)
            html = response.content.decode('utf-8-sig')
            if len(response.content) > 8_000_000 or blocked_page(html): raise ProviderError('ism: non-public/challenge index')
            if index == base: return [discover_ism_report(html, base, sector)]
            return sorted({urljoin(index, href) for href in Page(html).links
                           if re.fullmatch(rf'{re.escape(base)}{sector}/[a-z]+/', urljoin(index, href))})
        except ProviderError as error:
            failures.append(str(error))
            clients.diagnostics.append({'source': index, 'result': str(error)})
            return []
    # Prefer the PMI homepage's current View Report link; the other public paths
    # are independent fallbacks if the homepage or current report is unavailable.
    for candidate in discover(base):
        result = try_page(candidate)
        if result: return result
    for candidate in discover('https://www.ismworld.org/supply-management-news-and-reports/reports/'):
        result = try_page(candidate)
        if result: return result
    for d in candidates:
        result = try_page(base + sector + '/' + d.strftime('%B').lower() + '/')
        if result: return result
    # Inside Supply Management's monthly article is source-backed fallback.
    for d in candidates:
        publication = (d.replace(day=28) + timedelta(days=4)).replace(day=1)
        article = ('https://www.ismworld.org/supply-management-news-and-reports/news-publications/'
                   f'inside-supply-management-magazine/blog/{publication.year}/{publication:%Y-%m}/'
                   f'ism-pmi-reports-roundup-{d:%B}-{d.year}-{("manufacturing" if sector == "pmi" else "services")}/').lower()
        result = try_page(article, article=True)
        if result: return result
    raise ProviderError('ism: no validated public report; ' + '; '.join(dict.fromkeys(failures))[:240])


def fetch_publication(clients, mapping, start, end):
    provider = mapping['provider']
    if provider == 'ism': return fetch_ism(clients, mapping, start, end)
    base = ENDPOINTS[provider]
    def get(url):
        key = ('publication', url)
        if key not in clients.cache:
            response = clients.transport.request(provider, 'GET', url)
            if len(response.content) > 8_000_000: raise ProviderError('Publication response too large')
            clients.cache[key] = response.content
        return clients.cache[key]
    url = base + mapping.get('file', '')
    raw = get(url)
    extra = {}
    if provider == 'nyfed-sce':
        points = parse_sce(raw, mapping['sheet'], mapping['field'])
    elif provider == 'nyfed-gscpi':
        points, vintage = parse_gscpi(raw.decode('utf-8-sig'), end)
        extra['vintage'] = vintage
    elif provider == 'michigan':
        homepage = get(base).decode('utf-8-sig')
        points = parse_michigan(raw.decode('utf-8-sig'), mapping['field'], homepage)
        extra['releaseMetadataSha256'] = hashlib.sha256(homepage.encode()).hexdigest()
    elif provider in ('cboe', 'chicagofed'):
        points = parse_daily_csv(raw.decode('utf-8-sig'), provider)
    else: raise ProviderError('Unknown publication provider')
    clients.provenance[mapping['id']] = {'url': url, 'fileSha256': hashlib.sha256(raw).hexdigest(), **extra}
    return [p for p in points if start.isoformat()[:len(p['period'])] <= p['period'] <= end.isoformat()[:len(p['period'])]]
