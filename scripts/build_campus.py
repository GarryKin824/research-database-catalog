"""Build the portable edition from the same self-contained HTML as the release."""
import argparse
import gzip
import os
from pathlib import Path
import subprocess
from build_release import ROOT, archive, web

CAMPUS = ROOT/"campus"


def prepare():
    page = (ROOT/"docs/index.html").read_text(encoding="utf-8")
    qr = (CAMPUS/"qrcode.js").read_text(encoding="utf-8")
    if "</script" in qr.lower():
        raise ValueError("Unexpected inline script delimiter")
    prefix, app = page.rsplit("<script>", 1)
    source = (prefix+"<script>\n'use strict';\n"+qr+"\n"+app).encode("utf-8")
    (CAMPUS/"page.gz").write_bytes(gzip.compress(source,compresslevel=9,mtime=0))


def build(target, platform="windows"):
    prepare()
    exe = target.resolve()/("Luwen.exe" if platform=="windows" else "luwen")
    target.mkdir(exist_ok=True,parents=True)
    env = dict(os.environ, GOOS=platform, GOARCH="amd64", CGO_ENABLED="0")
    subprocess.run(["go","build","-trimpath","-buildvcs=false","-ldflags=-s -w","-o",str(exe),"."],
                   check=True,cwd=CAMPUS,env=env)
    items=[(exe.name,exe),("LICENSE", ROOT/"LICENSE"),("README.md",CAMPUS/"README.md"),
           ("QR-LICENSE.txt", CAMPUS/"QR-LICENSE.txt")]
    archive(target/("luwen-"+platform+".zip"),items)
    print(exe.name,exe.stat().st_size)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("--platform",choices=["windows","linux"],default="windows")
    parser.add_argument("--prepare-only",action="store_true")
    args=parser.parse_args()
    web()
    if args.prepare_only:
        prepare()
    else:
        build(args.directory,args.platform)
