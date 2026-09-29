"""Run independent publication providers, retaining successful updates and every failure."""
import argparse
import json
import subprocess
import sys
from pathlib import Path
from .providers.clients import PUBLICATION_URLS

INDEPENDENT_PROVIDERS = [*PUBLICATION_URLS, 'bundesbank']


def refresh(output, apply=False, providers=None):
    results = []
    for provider in providers or INDEPENDENT_PROVIDERS:
        folder = output / provider
        command = [sys.executable, '-m', 'backend.ingestion', '--apply' if apply else '--dry-run',
                   '--providers', provider, '--output', str(folder)]
        # Each subprocess owns the ingestion lock and re-reads the latest parent release.
        process = subprocess.run(command, capture_output=True, text=True)
        report_path = folder / 'report.json'
        report = json.loads(report_path.read_text()) if report_path.exists() else {'status': 'failed', 'error': 'Provider process did not produce a report'}
        if process.returncode and report.get('status') != 'failed': report = {'status': 'failed', 'error': 'Provider process failed'}
        results.append({'provider': provider, **report})
    failures = sum(r['status'] == 'failed' for r in results)
    summary = {'status': 'partial-failure' if failures else 'success', 'failedProviders': failures, 'providers': results}
    output.mkdir(parents=True, exist_ok=True)
    (output / 'report.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--providers', nargs='+', choices=INDEPENDENT_PROVIDERS)
    args = parser.parse_args()
    result = refresh(args.output, args.apply, args.providers)
    print(json.dumps({'status': result['status'], 'failedProviders': result['failedProviders'], 'output': str(args.output)}))
    raise SystemExit(1 if result['failedProviders'] else 0)


if __name__ == '__main__': main()
