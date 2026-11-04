#!/usr/bin/env python3
"""Install only the three reviewed website virtual hosts; restore on failure.

Run as root after API health and website tests pass. Does not alter certificates,
firewall, user permissions, or any other Nginx virtual host.
"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from datetime import datetime

NAMES = ('lumio-website.conf', 'lumio-website-preview.conf', 'lumio-website-ip-preview.conf')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def install(source):
    if os.geteuid() != 0:
        raise RuntimeError('Run from the existing server administrator session')
    target = Path('/etc/nginx/conf.d')
    candidates = {name: source / (name + '.example') for name in NAMES}
    for name, path in candidates.items():
        if not path.is_file() or path.is_symlink() or not (target / name).is_file():
            raise RuntimeError('Expected existing website config and reviewed source: ' + name)
    unrelated = {p.name: digest(p) for p in target.glob('*.conf') if p.name not in NAMES}
    subprocess.run(['nginx', '-t'], check=True)
    backup = Path('/var/backups/lumio-website-nginx') / datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    backup.mkdir(parents=True, mode=0o700)
    for name in NAMES:
        shutil.copy2(str(target / name), str(backup / name))

    def replace(src, dest):
        fd, tmp = tempfile.mkstemp(prefix='.lumio-website-', dir=str(target))
        try:
            with os.fdopen(fd, 'wb') as stream:
                stream.write(src.read_bytes())
                stream.flush()
                os.fsync(stream.fileno())
            os.chmod(tmp, 0o644)
            os.replace(tmp, str(dest))
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)

    try:
        for name, path in candidates.items():
            replace(path, target / name)
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        for name, expected in unrelated.items():
            if digest(target / name) != expected:
                raise RuntimeError('Unrelated config changed: ' + name)
    except BaseException:
        for name in NAMES:
            replace(backup / name, target / name)
        subprocess.run(['nginx', '-t'], check=True)
        subprocess.run(['systemctl', 'reload', 'nginx'], check=True)
        raise
    print('Website Nginx installed; backup=' + str(backup))
    for name in NAMES:
        print(name + ' sha256=' + digest(target / name))
    print('Unrelated virtual hosts unchanged')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    install(parser.parse_args().source.resolve())
