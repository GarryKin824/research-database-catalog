#!/usr/bin/env python3
"""Query the offline database dictionary and audit researcher-supplied CSV data."""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import csv
from datetime import date, datetime
import json
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
import unicodedata


BUNDLED_DATA = Path(__file__).resolve().parents[1] / 'assets'
DATA = BUNDLED_DATA
NULL_MARKERS = {'', 'na', 'n/a', 'null', 'nan', '<na>'}


def read_json(name):
    with (DATA / name).open(encoding='utf-8-sig') as stream:
        return json.load(stream)


def read_jsonl(name):
    with (DATA / name).open(encoding='utf-8-sig') as stream:
        return [json.loads(line) for line in stream if line.strip()]


def catalog():
    return [*read_jsonl('catalog.jsonl'), *read_jsonl('external_sources.jsonl')]


def tool_index():
    # Older private catalogs do not have this optional file. The bundled
    # survey applies only when both the catalog ID and source URL match.
    path = DATA / 'tool_options.jsonl'
    if path.is_file():
        rows = read_jsonl(path.name)
    else:
        with (BUNDLED_DATA / 'tool_options.jsonl').open(encoding='utf-8') as stream:
            rows = [json.loads(line) for line in stream if line.strip()]
    allowed = {r['id'] for r in catalog()
               if r.get('url') == f"https://library.xmu.edu.cn/info/5231/{r['id']}.htm"}
    return {row['source_id']: row for row in rows if row['source_id'] in allowed}


def optional_tools(record, index, brief=False):
    row = index.get(record['id'])
    if row is None:
        return None
    if not brief:
        return row
    return {key: row[key] for key in ('status', 'checked_on', 'runtime_test')} | {
        'candidate_count': len(row['candidates']),
        'candidate_names': [candidate['name'] for candidate in row['candidates']],
    }


def projects():
    return read_json('research_projects.json')


def name(record):
    return record.get('title') or record.get('name') or record['id']


def source_index():
    return {record['id']: record for record in catalog()}


def get_project(project_id):
    for project in projects():
        if project['id'] == project_id:
            return project
    raise ValueError(f'找不到研究 ID {project_id}')


def project_list():
    return [
        {
            'id': project['id'],
            'title': project['title'],
            'scope': project['scope'],
            'requirements': [
                {'id': requirement['id'], 'label': requirement['label']}
                for requirement in project['requirements']
            ],
        }
        for project in projects()
    ]


def normalized(value):
    return unicodedata.normalize('NFKC', str(value)).casefold()


def joined_text(obj):
    if isinstance(obj, dict):
        return ' '.join(f'{key} {joined_text(value)}' for key, value in obj.items())
    if isinstance(obj, (list, tuple)):
        return ' '.join(joined_text(value) for value in obj)
    return '' if obj is None else str(obj)


def find(query, limit):
    words = normalized(query).split()
    if not words:
        raise ValueError('请输入至少一个搜索词。')
    if limit < 1:
        raise ValueError('--limit 必须大于 0。')
    phrase = ' '.join(words)
    by_source = defaultdict(list)
    for entry in read_jsonl('research_matches.jsonl'):
        text = normalized(' '.join([
            entry['requirement_label'], entry['requirement_needed'], entry['evidence'],
        ]))
        by_source[entry['source_id']].append((text, entry))
    matches = []
    tools_by_source = tool_index()
    for item in catalog():
        subject = normalized(name(item))
        identity = normalized(item['id'])
        metadata = item.get('metadata', {})
        aliases = normalized(joined_text(metadata.get('别名', '')))
        metadata_text = normalized(joined_text({
            'metadata': metadata,
            'status': item.get('status'),
            'tags': item.get('tags'),
            'group': item.get('group'),
        }))
        descriptions = normalized(joined_text({
            'description': item.get('description'),
            'sections': item.get('sections'),
            'related': item.get('related'),
            'listLinks': item.get('listLinks'),
        }))
        research = by_source[item['id']]
        research_text = ' '.join(text for text, _ in research)
        hits = [entry for text, entry in research if any(word in text for word in words)]
        fields = (subject, identity, aliases, metadata_text, descriptions, research_text)
        if not all(any(word in field for field in fields) for word in words):
            continue
        score = (
            160 * (phrase == identity)
            + 140 * (phrase == subject)
            + 85 * (phrase in subject)
            + 55 * (phrase in aliases)
            + sum(
                24 * (word in subject) + 16 * (word in aliases)
                + 8 * (word in metadata_text) + 4 * (word in descriptions) + 5 * (word in research_text)
                for word in words
            )
            + max((max(0, 7 - hit['rank']) for hit in hits if hit['fit'] != 'not_suitable'), default=0)
        )
        brief = {
            'id': item['id'],
            'title': name(item),
            'group': item.get('group', '外部来源'),
            'status': item.get('status'),
            'url': item['url'],
            'aliases': metadata.get('别名'),
            'access_assessment': item.get('access_assessment'),
            'optional_tools': optional_tools(item, tools_by_source, brief=True),
            'matched_research': [
                {key: hit[key] for key in ('project_id', 'requirement_id', 'requirement_label', 'rank', 'fit')}
                for hit in hits
            ],
        }
        matches.append((score, brief))
    matches.sort(key=lambda pair: (-pair[0], normalized(pair[1]['title']), pair[1]['id']))
    return {'query': query, 'count': len(matches), 'results': [entry for _, entry in matches[:limit]]}


def show(source_id):
    record = source_index().get(source_id)
    if record is None:
        raise ValueError(f'找不到来源 ID {source_id}')
    return {
        'source': record,
        'optional_tools': optional_tools(record, tool_index()),
        'public_checks': [
            item for item in read_jsonl('public_checks.jsonl') if item.get('source_id') == source_id
        ],
    }


def plan(project_id, requirement_id):
    project = get_project(project_id)
    requirement = next(
        (part for part in project['requirements'] if part['id'] == requirement_id),
        None,
    )
    if requirement is None:
        raise ValueError(f'研究 {project_id} 中找不到需求 ID {requirement_id}')
    records = source_index()
    tools_by_source = tool_index()
    sources = []
    for match in sorted(requirement['sources'], key=lambda item: item['rank']):
        source = records.get(match['id'])
        if source is None:
            raise ValueError(f"需求 {requirement_id} 引用了未知来源 {match['id']}")
        sources.append({
            **match,
            'title': name(source),
            'official_url': source['url'],
            'optional_tools': optional_tools(source, tools_by_source),
            'access_assessment': source.get('access_assessment'),
        })
    return {
        'project_id': project_id,
        'project_title': project['title'],
        'requirement': {**requirement, 'sources': sources},
        'project_checks': project.get('checks', []),
    }


def build_sqlite(path):
    output = Path(path).expanduser().resolve()
    if output.exists():
        raise FileExistsError(f'输出已存在，请选择新路径：{output}')
    items = catalog()
    all_projects = projects()
    tools_by_source = tool_index()
    matches = read_jsonl('research_matches.jsonl')
    research_text = defaultdict(list)
    for match in matches:
        research_text[match['source_id']].append(joined_text({
            key: match[key] for key in ('requirement_label', 'requirement_needed', 'evidence')
        }))
    with tempfile.TemporaryDirectory(dir=output.parent) as tempdir:
        temporary = Path(tempdir) / 'catalog.sqlite3'
        connection = sqlite3.connect(temporary)
        try:
            connection.execute('PRAGMA foreign_keys=ON')
            connection.executescript("""
                CREATE TABLE source (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL,
                    catalog_status TEXT, search_text TEXT NOT NULL, record_json TEXT NOT NULL
                );
                CREATE TABLE project (id TEXT PRIMARY KEY, title TEXT NOT NULL, record_json TEXT NOT NULL);
                CREATE TABLE requirement (
                    project_id TEXT NOT NULL REFERENCES project(id), id TEXT NOT NULL,
                    label TEXT NOT NULL, needed TEXT NOT NULL, PRIMARY KEY(project_id,id)
                );
                CREATE TABLE research_match (
                    project_id TEXT NOT NULL, requirement_id TEXT NOT NULL,
                    source_id TEXT NOT NULL REFERENCES source(id), priority INTEGER NOT NULL,
                    fit TEXT NOT NULL, evidence TEXT NOT NULL, record_json TEXT NOT NULL,
                    PRIMARY KEY(project_id,requirement_id,source_id),
                    FOREIGN KEY(project_id,requirement_id) REFERENCES requirement(project_id,id)
                );
                CREATE TABLE optional_tool_survey (
                    source_id TEXT PRIMARY KEY REFERENCES source(id),
                    status TEXT NOT NULL, checked_on TEXT NOT NULL, record_json TEXT NOT NULL
                );
                CREATE INDEX research_match_by_source ON research_match(source_id);
            """)
            connection.executemany('INSERT INTO source VALUES (?,?,?,?,?,?)', [
                (item['id'], name(item), item['url'], item.get('status'),
                 normalized(joined_text(item) + ' ' + ' '.join(research_text[item['id']])),
                 json.dumps(item, ensure_ascii=False))
                for item in items
            ])
            connection.executemany('INSERT INTO project VALUES (?,?,?)', [
                (p['id'], p['title'], json.dumps(p, ensure_ascii=False)) for p in all_projects
            ])
            connection.executemany('INSERT INTO requirement VALUES (?,?,?,?)', [
                (p['id'], requirement['id'], requirement['label'], requirement['needed'])
                for p in all_projects for requirement in p['requirements']
            ])
            connection.executemany('INSERT INTO research_match VALUES (?,?,?,?,?,?,?)', [
                (match['project_id'], match['requirement_id'], match['source_id'], match['rank'],
                 match['fit'], match['evidence'], json.dumps(match, ensure_ascii=False))
                for match in matches
            ])
            connection.executemany('INSERT INTO optional_tool_survey VALUES (?,?,?,?)', [
                (key, row['status'], row['checked_on'], json.dumps(row, ensure_ascii=False))
                for key, row in tools_by_source.items()
            ])
            connection.commit()
        finally:
            connection.close()
        with temporary.open('rb') as source, output.open('xb') as destination:
            try:
                shutil.copyfileobj(source, destination)
            except OSError:
                destination.close()
                output.unlink()
                raise
    return {'file': str(output), 'sources': len(items), 'projects': len(all_projects), 'matches': len(matches)}


def columns(tokens):
    return list(dict.fromkeys(
        field.strip()
        for group in (tokens or [])
        for token in group
        for field in token.split(',')
        if field.strip()
    ))


def is_null(value):
    return value.strip().casefold() in NULL_MARKERS


def parse_bound(value):
    return date.fromisoformat(value) if value else None


def audit_csv(args):
    if (args.start or args.end) and not args.date_column:
        raise ValueError('--start 和 --end 需要配合 --date-column。')
    start = parse_bound(args.start)
    end = parse_bound(args.end)
    if start and end and start > end:
        raise ValueError('--start 必须早于或等于 --end。')
    required = columns(args.required)
    keys = columns(args.key)
    if not required:
        raise ValueError('--required 至少需要一个列名。')
    all_needed = list(dict.fromkeys(required + keys + ([args.date_column] if args.date_column else [])))
    row_count = blank_rows = odd_rows = 0
    nulls = Counter()
    seen_keys = set()
    repeated_keys = set()
    duplicate_key_rows = incomplete_key_rows = 0
    first_date = last_date = None
    valid_dates = invalid_dates = missing_dates = 0

    with Path(args.path).expanduser().open(encoding=args.encoding, newline='') as stream:
        reader = csv.reader(stream, strict=True)
        header = [column.strip() for column in next(reader, [])]
        positions = {column: i for i, column in enumerate(header)}
        missing_cols = [column for column in all_needed if column not in positions]
        duplicate_cols = [column for column, count in Counter(header).items() if count > 1]
        tracked = [column for column in all_needed if column in positions and column not in duplicate_cols]
        has_key = all(key in tracked for key in keys)
        has_date = args.date_column is not None and args.date_column in tracked
        for row in reader:
            if not row or all(not value.strip() for value in row):
                blank_rows += 1
                continue
            row_count += 1
            if len(row) != len(header):
                odd_rows += 1
            observed = {
                column: row[positions[column]].strip() if positions[column] < len(row) else ''
                for column in tracked
            }
            for column, value in observed.items():
                if is_null(value):
                    nulls[column] += 1
            if keys and has_key:
                key = tuple(observed[column] for column in keys)
                if any(is_null(value) for value in key):
                    incomplete_key_rows += 1
                elif key in seen_keys:
                    duplicate_key_rows += 1
                    repeated_keys.add(key)
                else:
                    seen_keys.add(key)
            if has_date:
                value = observed[args.date_column]
                if is_null(value):
                    missing_dates += 1
                    continue
                try:
                    current = datetime.strptime(value, args.date_format).date()
                except ValueError:
                    invalid_dates += 1
                    continue
                valid_dates += 1
                first_date = current if first_date is None else min(first_date, current)
                last_date = current if last_date is None else max(last_date, current)

    covers_start = None if start is None or first_date is None else first_date <= start
    covers_end = None if end is None or last_date is None else last_date >= end
    passed = bool(
        header and all(header) and row_count and not missing_cols and not duplicate_cols
        and not odd_rows and not nulls and not duplicate_key_rows and not invalid_dates
        and (start is None or covers_start) and (end is None or covers_end)
    )
    return {
        'passed': passed,
        'file': str(Path(args.path)),
        'encoding': args.encoding,
        'header': header,
        'nonempty': row_count > 0,
        'row_count': row_count,
        'blank_rows': blank_rows,
        'row_length_mismatches': odd_rows,
        'required_columns': required,
        'missing_columns': missing_cols,
        'duplicate_columns': duplicate_cols,
        'blank_header_columns': header.count(''),
        'null_counts': {column: nulls[column] for column in tracked},
        'key_check': None if not keys else {
            'columns': keys,
            'evaluated': has_key,
            'rows_with_incomplete_key': incomplete_key_rows,
            'duplicate_key_rows': duplicate_key_rows,
            'distinct_repeated_keys': len(repeated_keys),
        },
        'date_check': None if args.date_column is None else {
            'column': args.date_column,
            'format': args.date_format,
            'evaluated': has_date,
            'valid': valid_dates,
            'invalid': invalid_dates,
            'missing': missing_dates,
            'min': first_date.isoformat() if first_date is not None else None,
            'max': last_date.isoformat() if last_date is not None else None,
            'expected_start': start.isoformat() if start is not None else None,
            'expected_end': end.isoformat() if end is not None else None,
            'covers_start': covers_start,
            'covers_end': covers_end,
        },
        'scope': '仅检查本地导出样本。日期为边界核对。账号、订购、数据完整性和访问证据状态由独立核验记录管理。',
    }


def parser():
    root = argparse.ArgumentParser(description='离线查询厦门大学图书馆数据库字典及研究取数计划。使用 UTF-8 输出 JSON。')
    root.add_argument('--data-dir', type=Path, help='包含兼容 JSON/JSONL 文件的目录。默认使用公开快照。')
    subs = root.add_subparsers(dest='command', required=True)
    subs.add_parser('projects', help='列出研究项目和需求 ID。')
    search = subs.add_parser('find', help='在名称、别名、用法和研究需求中查找关键词。')
    search.add_argument('query', help='单个关键词，或用引号包裹多个空格分隔词。')
    search.add_argument('--limit', type=int, default=20, help='最多返回的匹配数量，默认为 20。')
    detail = subs.add_parser('show', help='按来源 ID 显示完整词条和公开核验记录。')
    detail.add_argument('source_id', help='目录数字 ID 或扩展来源的 ext- ID。')
    project = subs.add_parser('project', help='按 ID 查看项目、数据需求和候选来源。')
    project.add_argument('project_id')
    match = subs.add_parser('plan', help='查看单项研究需求的来源优先序和样本核验。')
    match.add_argument('project_id')
    match.add_argument('requirement_id')
    index = subs.add_parser('build-sqlite', help='从当前目录数据生成 SQLite 索引。')
    index.add_argument('path', help='新的 SQLite 输出路径。')
    audit = subs.add_parser(
        'audit-csv',
        help='核验本地 CSV 的字段、缺失、主键和日期边界。',
        epilog='示例  audit-csv sample.csv --required 证券代码 交易日期 换手率 --key 证券代码 交易日期 --date-column 交易日期 --start 2016-01-01 --end 2025-12-31',
    )
    audit.add_argument('path', help='导出的本地 CSV 路径。')
    audit.add_argument('--required', nargs='+', action='append', required=True, help='预期列名，支持空格或逗号分隔。')
    audit.add_argument('--date-column', help='需检查的日期列。')
    audit.add_argument('--date-format', default='%Y-%m-%d', help='文件中的日期格式，默认 %%Y-%%m-%%d。')
    audit.add_argument('--key', nargs='+', action='append', help='用于查重的一列或多列，支持空格或逗号分隔。')
    audit.add_argument('--start', help='预期覆盖开始日期，采用 YYYY-MM-DD。')
    audit.add_argument('--end', help='预期覆盖结束日期，采用 YYYY-MM-DD。')
    audit.add_argument('--encoding', default='utf-8-sig', help='CSV 编码，默认为 utf-8-sig。')
    return root


def main():
    global DATA
    args = parser().parse_args()
    if args.data_dir is not None:
        DATA = args.data_dir.expanduser().resolve()
    try:
        if args.command == 'projects':
            result = project_list()
        elif args.command == 'find':
            result = find(args.query, args.limit)
        elif args.command == 'show':
            result = show(args.source_id)
        elif args.command == 'project':
            result = get_project(args.project_id)
        elif args.command == 'plan':
            result = plan(args.project_id, args.requirement_id)
        elif args.command == 'build-sqlite':
            result = build_sqlite(args.path)
        else:
            result = audit_csv(args)
    except (OSError, ValueError, LookupError, csv.Error, sqlite3.Error) as error:
        print(f'错误：{error}', file=sys.stderr)
        return 2
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1 if args.command == 'audit-csv' and not result['passed'] else 0


if __name__ == '__main__':
    raise SystemExit(main())
