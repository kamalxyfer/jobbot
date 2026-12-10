import concurrent.futures
import html
from html.parser import HTMLParser
import json
import re
import urllib.request
from urllib.parse import urlsplit, urlunsplit


class TextParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1
        if tag in ('p', 'br', 'div', 'li', 'h1', 'h2', 'h3', 'tr'):
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.hidden:
            self.hidden -= 1
        if tag in ('p', 'div', 'li', 'h1', 'h2', 'h3', 'tr'):
            self.parts.append('\n')

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def plain(value):
    parser = TextParser()
    parser.feed(html.unescape(value or ''))
    return '\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())


def web_url(value):
    parsed = urlsplit(value.strip())
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError('Use an HTTPS job URL.')
    return urlunsplit(parsed._replace(fragment=''))


def request_json(url, opener=urllib.request.urlopen):
    request = urllib.request.Request(url, headers={'User-Agent': 'Kamal-Job-Bot/1.0', 'Accept': 'application/json'})
    with opener(request, timeout=18) as response:
        data = response.read(16_000_001)
    if len(data) > 16_000_000:
        raise ValueError('Feed exceeded 16 MB.')
    return json.loads(data)


ENDPOINTS = {
    'greenhouse': 'https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true',
    'lever': 'https://api.lever.co/v0/postings/{}?mode=json',
    'lever-eu': 'https://api.eu.lever.co/v0/postings/{}?mode=json',
    'ashby': 'https://api.ashbyhq.com/posting-api/job-board/{}?includeCompensation=true',
}


def parse_boards(value):
    boards = {}
    for line in value.splitlines():
        if not line.strip():
            continue
        parts = [part.strip() for part in line.split(':', 2)]
        if len(parts) != 3 or parts[0].lower() not in ENDPOINTS or not re.fullmatch(r'[\w-]{1,100}', parts[1], re.ASCII) or not parts[2]:
            raise ValueError(f'Invalid board: {line[:100]}. Use Provider:slug:Company.')
        boards[(parts[0].lower(), parts[1])] = parts[2]
    return [(source, slug, company) for (source, slug), company in boards.items()]


def get_board(board, fetch=request_json):
    source, slug, company = board
    endpoint = ENDPOINTS[source].format(slug)
    data = fetch(endpoint + '&limit=100&skip=0' if source.startswith('lever') else endpoint)
    if source.startswith('lever'):
        entries = list(data)
        for page in range(1, 31):
            if len(data) < 100:
                break
            data = fetch(f'{endpoint}&limit=100&skip={page * 100}')
            entries.extend(data)
        else:
            if len(data) >= 100:
                raise ValueError('Lever feed exceeds pagination limit.')
        data = entries
    if source == 'greenhouse':
        entries = ((j['id'], j['title'], (j.get('location') or {}).get('name'),
                    plain(j.get('content')), j.get('absolute_url'), j.get('updated_at'), False)
                   for j in data['jobs'])
    elif source.startswith('lever'):
        entries = ((j['id'], j['text'], ', '.join(j['categories'].get('allLocations') or [j['categories'].get('location') or '']),
                    j.get('descriptionPlain') or plain(j.get('description')), j.get('applyUrl') or j.get('hostedUrl'),
                    '', j.get('workplaceType') == 'remote') for j in data)
    else:
        entries = ((j['jobUrl'].rstrip('/').split('/')[-1], j['title'],
                    ', '.join(filter(None, [j.get('location'), *[x.get('location') for x in (j.get('secondaryLocations') or [])]])),
                    j.get('descriptionPlain') or plain(j.get('descriptionHtml')), j.get('applyUrl') or j.get('jobUrl'),
                    j.get('publishedAt'), (j.get('workplaceType') or '').lower() == 'remote' or (not j.get('workplaceType') and j.get('isRemote', False))) for j in data['jobs'] if j.get('isListed', True))
    pay_by_id = {}
    if source == 'ashby':
        for posting in data['jobs']:
            values = []
            for tier in (posting.get('compensation') or {}).get('compensationTiers') or []:
                for component in tier.get('components') or []:
                    if str(component.get('currencyCode', '')).upper() != 'INR':
                        continue
                    if str(component.get('interval', '')).lower() not in {'year', 'yearly', 'annual', 'annually'}:
                        continue
                    if str(component.get('compensationType', '')).lower() not in {'salary', 'base salary', 'base', 'basesalary'}:
                        continue
                    low, high = component.get('minValue'), component.get('maxValue')
                    if isinstance(low, (int, float)) and isinstance(high, (int, float)) and 0 < low <= high:
                        values.append((low / 100000, high / 100000))
            if len(values) == 1:
                pay_by_id[posting['jobUrl'].rstrip('/').split('/')[-1]] = values[0]
    jobs = []
    for ident, title, location, desc, url, published, remote in entries:
        try:
            url = web_url(url or '')
        except ValueError:
            continue
        jobs.append(dict(key=f'{source}:{slug}:{ident}', source=source, company=company,
                         title=title, location=location or '', description=(desc or '')[:24000],
                         url=url, published=published or '', remote=bool(remote), pay=pay_by_id.get(str(ident))))
    return jobs


def search(boards):
    jobs, errors = [], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(get_board, board): board for board in boards}
        for future in concurrent.futures.as_completed(futures):
            try:
                jobs.extend(future.result())
            except (OSError, ValueError, KeyError, TypeError) as error:
                source, slug, _ = futures[future]
                errors.append(f'{source}:{slug}: {error}')
    return jobs, sorted(errors)
