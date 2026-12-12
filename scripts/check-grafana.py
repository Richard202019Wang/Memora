"""Check the local, read-only Grafana installation without sending a question or reading notes."""
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'http://127.0.0.1:13000'
SOURCE = '/api/datasources/proxy/uid/memora-prometheus/api/v1/query'
CLIENT = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def fetch(path):
    with CLIENT.open(ORIGIN + path, timeout=6) as response:
        return json.load(response)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    health = fetch('/api/health')
    require(health.get('database') == 'ok', 'Grafana database is unavailable.')
    board = json.loads((ROOT / 'docker/monitor/grafana/boards/overview.json').read_text())
    loaded = fetch('/api/dashboards/uid/' + board['uid'])
    meta = loaded['meta']
    require(meta.get('provisioned') and meta.get('canEdit') is False and meta.get('canSave') is False,
            'Expected a provisioned dashboard with read-only local access.')
    require(fetch('/api/datasources/uid/memora-prometheus/health')['status'] == 'OK',
            'Grafana cannot query Prometheus.')
    deployed = {panel['id']: panel for panel in loaded['dashboard']['panels']}
    checked = 0
    populated = 0
    for panel in board['panels']:
        title = panel['title']
        current = deployed[panel['id']]
        require(current['title'] == title, f'Title mismatch for {title}.')
        for target in panel.get('targets', []):
            query = target['expr']
            require(current['datasource']['uid'] == 'memora-prometheus'
                    and any(t['expr'] == query for t in current['targets']), f'Stale query for {title}.')
            data = fetch(SOURCE + '?' + urllib.parse.urlencode({'query': query}))
            require(data['status'] == 'success', f'Prometheus rejected {title}.')
            rows = data['data']['result']
            if query == 'up{job="memora"}':
                require(len(rows) == 1 and float(rows[0]['value'][1]) == 1,
                        'Check the Memora target at http://127.0.0.1:19090/targets.')
            if query in ('memora_in_flight{job="memora"}', 'memora_heap_bytes{job="memora"}'):
                require(rows, f'Missing current sample for {title}.')
            checked += 1
            populated += bool(rows)
    print(f"Grafana {health['version']} · read-only · {checked} queries verified · "
          f"{populated} with current samples. An idle notebook can have blank timing charts.")
    print(ORIGIN + meta['url'])


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, KeyError, ValueError) as error:
        sys.exit(f'Grafana check failed. {error}')
