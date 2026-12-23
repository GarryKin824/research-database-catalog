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
import discovery
from panel_check import Panel, ordinal


BUNDLED_DATA = Path(__file__).resolve().parents[1] / 'assets'
DATA = BUNDLED_DATA
NULL_MARKERS = {'', 'na', 'n/a', 'null', 'nan', '<na>'}


def read_json(name):
    if name in ('external_sources.jsonl','public_checks.jsonl','research_matches.jsonl','research_projects.json') and not (DATA/name).exists():
        return []
    with (DATA / name).open(encoding='utf-8-sig') as stream:
        return json.load(stream)


def read_jsonl(name):
    if name in ('external_sources.jsonl','public_checks.jsonl','research_matches.jsonl','research_projects.json') and not (DATA/name).exists():
        return []
    with (DATA / name).open(encoding='utf-8-sig') as stream:
        return [json.loads(line) for line in stream if line.strip()]


def catalog():
    return [*read_jsonl('catalog.jsonl'), *read_jsonl('external_sources.jsonl')]


def tool_index():
    items = {r["id"] for r in catalog()}
    files = ["tool_options.jsonl", "public_tools.jsonl"]
    return {r["source_id"]: r for name in files if (DATA / name).is_file()
            for r in read_jsonl(name) if r["source_id"] in items}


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
    if DATA == BUNDLED_DATA:
        return []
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


def find(query, limit, literal=False):
    words = normalized(query).split()
    if not words:
        raise ValueError('请输入至少一个搜索词。')
    if limit < 1:
        raise ValueError('--limit 必须大于 0。')
    phrase = ' '.join(words)
    by_source = defaultdict(list)
    for entry in ([] if DATA == BUNDLED_DATA else read_jsonl('research_matches.jsonl')):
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
    legacy = [entry for _,entry in matches]
    if DATA != BUNDLED_DATA or literal:
        return {'query': query, 'count': len(matches), 'results': legacy[:limit]}
    enriched = []
    cached = {r['id']:r for r in legacy}
    raw = source_index()
    sources = discovery.index()
    for sid,reason in discovery.source_hits(query):
        entry = sources[sid]
        rec = raw.get(sid,{})
        result = cached.pop(sid, None) or {
            'id':sid, 'title':entry['name'], 'url':entry['url'], 'group':rec.get('group','外部来源'),
            'status':entry.get('status'), 'aliases':entry['tags'],
            'access_assessment':rec.get('access_assessment'), 'optional_tools':optional_tools({'id':sid},tools_by_source,brief=True),
            'matched_research':[]}
        enriched.append(dict(result, reason=reason, kind=entry['kind'], notices=entry.get('notes',[]), direct=entry.get('direct')))
    if not (discovery.compact(query).isascii() and len(discovery.compact(query))<=4):
        enriched.extend(cached.values())
    return {'query':query, 'count':len(enriched),'results':enriched[:limit]}


def show(source_id):
    record = source_index().get(source_id)
    extra = {}
    if DATA == BUNDLED_DATA and source_id in discovery.index():
        profile = discovery.details(source_id)
        extra = {'discovery':profile}
        if not record:
            record = profile['source']
    if record is None:
        raise ValueError(f'找不到来源 ID {source_id}')
    return {
        **extra,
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
    matches = [] if DATA == BUNDLED_DATA else read_jsonl('research_matches.jsonl')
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
    entities = columns(args.entity)
    if args.frequency and not args.date_column:
        raise ValueError('--frequency 需要 --date-column')
    if not args.frequency and (args.balanced or entities):
        raise ValueError('--entity 和 --balanced 需要 --frequency')
    if args.frequency and args.date_column in entities:
        raise ValueError('主体列不能包含时间列')
    panel = Panel(args.frequency, entities, start, end, args.balanced) if args.frequency else None
    all_needed = list(dict.fromkeys(required + keys + entities + ([args.date_column] if args.date_column else [])))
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
            current = None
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
            if has_date:
                first_date = current if first_date is None else min(first_date, current)
                last_date = current if last_date is None else max(last_date, current)
            if panel:
                group = tuple(observed.get(col,'').strip() for col in entities)
                panel.add(None if any(is_null(x) for x in group) else group, current)

    covers_start = None if start is None or first_date is None else first_date <= start
    covers_end = None if end is None or last_date is None else last_date >= end
    if panel and first_date is not None:
        if start:
            covers_start = ordinal(first_date, args.frequency) <= ordinal(start, args.frequency)
        if end:
            covers_end = ordinal(last_date, args.frequency) >= ordinal(end, args.frequency)
    passed = bool(
        header and all(header) and row_count and not missing_cols and not duplicate_cols
        and not odd_rows and not nulls and not duplicate_key_rows and not invalid_dates
        and (start is None or covers_start) and (end is None or covers_end)
    )
    panel_report = panel.result() if panel else None
    if panel_report:
        passed = passed and panel_report['passed']
    return {
        'panel_check': panel_report,
        'passed': passed,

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
        'scope': '日期默认按日比较，指定频率时按周期比较。样本结果只适用于已导出记录。',
    }


def parser():
    root = argparse.ArgumentParser(description='鹭问 · 研究问题、公开指标、厦大馆藏与批量取数。UTF-8 JSON。')
    root.add_argument('--data-dir', type=Path, help='包含兼容 JSON/JSONL 文件的目录。默认使用公开快照。')
    subs = root.add_subparsers(dest='command', required=True)
    discovery.add_commands(subs)
    subs.add_parser('projects', help='列出自备目录的项目。公开版不包含项目。')
    search = subs.add_parser('find', help='在名称、别名、用法和研究需求中查找关键词。')
    search.add_argument('query', help='单个关键词，或用引号包裹多个空格分隔词。')
    search.add_argument('--limit', type=int, default=20, help='最多返回的匹配数量，默认为 20。')
    search.add_argument('--literal', action='store_true', help='仅按目录原词匹配。')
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
        epilog='示例  audit-csv sample.csv --required region date value --key region date --date-column date',
    )
    audit.add_argument('path', help='导出的本地 CSV 路径。')
    audit.add_argument('--required', nargs='+', action='append', required=True, help='预期列名，支持空格或逗号分隔。')
    audit.add_argument('--date-column', help='需检查的日期列。')
    audit.add_argument('--date-format', default='%Y-%m-%d', help='文件中的日期格式，默认 %%Y-%%m-%%d。')
    audit.add_argument('--key', nargs='+', action='append', help='用于查重的一列或多列，支持空格或逗号分隔。')
    audit.add_argument('--start', help='预期覆盖开始日期，采用 YYYY-MM-DD。')
    audit.add_argument('--end', help='预期覆盖结束日期，采用 YYYY-MM-DD。')
    audit.add_argument('--encoding', default='utf-8-sig', help='CSV 编码，默认为 utf-8-sig。')
    audit.add_argument('--frequency', choices=['year','quarter','month'], help='按指定频率检查每个主体是否逐期有一行。')
    audit.add_argument('--entity', nargs='+', action='append', help='主体列，省略则整表视为一个序列。')
    audit.add_argument('--balanced', action='store_true', help='要求每个已出现的主体覆盖完整起止区间。')
    return root


def main():
    global DATA
    args = parser().parse_args()
    if args.data_dir is not None:
        DATA = args.data_dir.expanduser().resolve()
    try:
        if args.command in discovery.COMMANDS:
            if DATA != BUNDLED_DATA:
                raise ValueError('自备目录可使用 find、show、projects、project、plan、audit-csv 和 build-sqlite。')
            result = discovery.run(args)
        elif args.command == 'projects':
            result = project_list()
        elif args.command == 'find':
            result = find(args.query, args.limit, args.literal)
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
