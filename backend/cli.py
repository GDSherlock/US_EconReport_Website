import argparse
from pathlib import Path
from backend.store import DEFAULT_DB, ROOT, migrate, export

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['migrate', 'export', 'prepare'])
    parser.add_argument('--db', type=Path, default=DEFAULT_DB)
    parser.add_argument('--source', type=Path, default=ROOT/'src/data/macro')
    parser.add_argument('--output', type=Path, default=ROOT/'var/export/macro')
    args = parser.parse_args()
    if args.command in ('migrate', 'prepare'):
        migrate(args.source, args.db)
    if args.command in ('export', 'prepare'):
        export(args.db, args.output)
    print(f'{args.command}: {args.db}')

if __name__ == '__main__':
    main()
