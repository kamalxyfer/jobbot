from datetime import datetime, timezone
import json
from pathlib import Path
import shutil

from feeds import parse_boards, search

BOARDS = """Greenhouse:zinnia:Zinnia
Greenhouse:inizio:Inizio
Lever:paytm:Paytm
Lever:paytmpayments:Paytm Payments Services
Ashby:Ontic:Ontic
Ashby:better-mortgage:Better Mortgage
Ashby:humanarchive:Human Archive
Greenhouse:quantiq:Quantiq
Lever:thinkahead:AHEAD
Greenhouse:clearviewhealthcarepartners:ClearView Healthcare Partners
Ashby:Commure:Commure
Greenhouse:onarchipelago:Archipelago Analytics"""
out = Path('dist')
out.mkdir(exist_ok=True)
for name in ('index.html', 'ui.css', 'app.js', 'matching.js'):
    shutil.copyfile(name, out / name)
jobs, errors = search(parse_boards(BOARDS))
for job in jobs:
    job['description'] = job['description'][:6500]
snapshot = {'checked_at': datetime.now(timezone.utc).isoformat(), 'jobs': jobs,
            'sources': len(parse_boards(BOARDS)), 'errors': errors}
(out / 'jobs.json').write_text(json.dumps(snapshot, ensure_ascii=False), encoding='utf-8')
print(f"{len(jobs)} current postings across {snapshot['sources']-len(errors)} source feeds.")
for error in errors:
    print(error)
