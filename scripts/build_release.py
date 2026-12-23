"""Build the static site and both downloadable clients without network access."""
from pathlib import Path
import argparse
import tempfile
import shutil
import sys
import zipfile
from build_plugin import build as plugin, ROOT, SKILL

sys.path.insert(0,str(ROOT/"web"))
from build import build as web


def archive(path, entries):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=8) as output:
        for name, source in sorted(entries):
            if not source.is_file() or source.is_symlink():
                raise ValueError("Expected a regular file")
            info=zipfile.ZipInfo(name)
            info.external_attr=(0o100755 if name=="luwen" else 0o100644) << 16
            output.writestr(info,source.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=8)


def release(out):
    if out.exists() and any(out.iterdir()):
        raise ValueError("Choose an empty release directory.")
    out.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        root=Path(tmp)
        extension=root/"extension"
        agent=root/"luwen-agent"
        web(extension,out)
        archive(ROOT/"docs/luwen-web.zip",[("index.html",ROOT/"docs/index.html")])
        for platform in ("windows","posix"):
            plugin(agent/platform,platform)
        shutil.copyfile(ROOT/"scripts/PLUGIN.md",agent/"README.md")
        parts=[(p.relative_to(root).as_posix(),p) for p in agent.rglob("*") if p.is_file()]
        archive(out/"luwen-agent.zip",parts)
        standalone=[(SKILL.name+"/SKILL.md",SKILL/"SKILL.md"),(SKILL.name+"/LICENSE",ROOT/"LICENSE")]
        for folder in ("assets","scripts","agents","references"):
            for src in (SKILL/folder).glob("*"):
                if src.is_file() and src.suffix in {".py",".md",".tsv",".json",".jsonl",".yaml"}:
                    if src.name.startswith(("research_projects.","research_matches.")):
                        raise ValueError("Do not include project data.")
                    standalone.append((src.relative_to(SKILL.parent).as_posix(),src))
        archive(out/"luwen-skill.zip",standalone)
        files=[(p.name,p) for p in extension.iterdir()]
        archive(out/"luwen-extension.zip",[*files,("LICENSE",ROOT/"LICENSE")])
    page=out/"index.html"
    html=page.read_text(encoding="utf-8")
    html=html.replace("</head>",'<meta name="luwen-downloads" content="local">\n</head>',1)
    page.write_text(html,encoding="utf-8",newline="\n")


if __name__=="__main__":
    arg=argparse.ArgumentParser()
    arg.add_argument("directory",type=Path)
    release(arg.parse_args().directory)
