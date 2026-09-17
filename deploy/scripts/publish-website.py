#!/usr/bin/env python3
"""Publish the reviewed company website with atomic switching (Python 3.6+).

No npm, Docker, sudo or external network is needed. Only a pre-created,
deployment-user-owned website root and loopback Nginx listener are required.
"""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import signal
import stat
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid


VERSION = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$')
PATH_COMPONENT = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
EXTENSIONS = {'.html', '.css', '.js', '.svg', '.png', '.jpg', '.jpeg',
              '.webp', '.avif', '.gif', '.ico', '.woff', '.woff2'}
FORBIDDEN = {'private', 'secrets', 'tests', 'test', 'fixtures', 'node_modules',
             'output', 'out', 'docs', 'deploy'}
MAX_FILES = 256
MAX_BYTES = 50 * 1024 * 1024
REQUIRED_PAGES = {'index.html', 'about.html', 'support.html', 'privacy.html', '404.html'}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def checked_path(value):
    raw = Path(value)
    require('..' not in raw.parts, 'Path traversal is not allowed')
    path = Path(os.path.abspath(str(raw)))
    for component in list(reversed(path.parents)) + [path]:
        require(not component.is_symlink(), 'Symlink in path: ' + str(component))
    return path


def public_name(name):
    parts = PurePosixPath(name).parts
    require(bool(parts) and name == '/'.join(parts)
            and all(PATH_COMPONENT.fullmatch(p) and p.lower() not in FORBIDDEN for p in parts),
            'Unsafe public path: ' + name)
    require(PurePosixPath(name).suffix.lower() in EXTENSIONS
            or name in ('robots.txt', 'sitemap.xml'), 'Unexpected non-public file: ' + name)
    return name


def file_hash(path):
    result = hashlib.sha256()
    with open(str(path), 'rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            result.update(chunk)
    return result.hexdigest()


def inventory(source, allow_readme=False):
    result = {}
    total = 0
    for directory, dirs, files in os.walk(str(source), followlinks=False):
        for name in dirs + files:
            path = Path(directory) / name
            require(not path.is_symlink(), 'Symlink in source: ' + str(path))
            relative = path.relative_to(source).as_posix()
            if path.is_dir():
                require(all(PATH_COMPONENT.fullmatch(p) and p.lower() not in FORBIDDEN
                            for p in PurePosixPath(relative).parts), 'Unsafe source directory: ' + relative)
                continue
            require(stat.S_ISREG(path.stat().st_mode), 'Non-regular source file: ' + relative)
            if allow_readme and relative == 'README.md':
                continue
            public_name(relative)
            size = path.stat().st_size
            total += size
            require(total <= MAX_BYTES and len(result) < MAX_FILES, 'Website exceeds size/file limit')
            result[relative] = {'bytes': size, 'sha256': file_hash(path)}
    require(REQUIRED_PAGES <= set(result), 'Missing core pages: ' + ', '.join(sorted(REQUIRED_PAGES - set(result))))
    return result


def sync_dir(path):
    descriptor = os.open(str(path), os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def write_json(path, value):
    temporary = path.parent / ('.write-' + uuid.uuid4().hex)
    try:
        with open(str(temporary), 'x') as stream:
            json.dump(value, stream, sort_keys=True, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(str(temporary), 0o600)
        os.replace(str(temporary), str(path))
        sync_dir(path.parent)
    finally:
        if temporary.exists():
            temporary.unlink()


@contextlib.contextmanager
def locked_root(value):
    root = checked_path(value)
    require(root.is_dir() and root != Path('/') and root != Path.home(), 'Create a dedicated website root first')
    releases = checked_path(root / 'releases')
    releases.mkdir(mode=0o755, exist_ok=True)
    lock = root / '.publish.lock'
    descriptor = os.open(str(lock), os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        require(stat.S_ISREG(os.fstat(descriptor).st_mode), 'Invalid lock file')
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield root
    finally:
        os.close(descriptor)


def release_manifest(root, target):
    parts = PurePosixPath(target).parts
    require(len(parts) == 3 and parts[0] == 'releases' and VERSION.fullmatch(parts[1])
            and parts[2] == 'public' and target == '/'.join(parts), 'Unexpected current symlink target')
    public = checked_path(root / target)
    manifest_file = checked_path(public.parent / 'manifest.json')
    require(public.is_dir() and manifest_file.is_file(), 'Incomplete release')
    manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
    require(manifest.get('version') == parts[1] and isinstance(manifest.get('files'), dict), 'Invalid release manifest')
    require(inventory(public) == manifest['files'], 'Release checksum mismatch')
    return manifest


def current_target(root):
    current = root / 'current'
    if not os.path.lexists(str(current)):
        return None
    require(current.is_symlink(), 'Refusing to replace non-symlink current')
    target = os.readlink(str(current))
    release_manifest(root, target)
    return target


def switch(root, target):
    current = root / 'current'
    if target is None:
        require(not os.path.lexists(str(current)) or current.is_symlink(), 'Unexpected current file')
        if current.is_symlink():
            current.unlink()
    else:
        release_manifest(root, target)
        temporary = root / ('.current-' + uuid.uuid4().hex)
        try:
            os.symlink(target, str(temporary))
            os.replace(str(temporary), str(current))
        finally:
            if temporary.is_symlink():
                temporary.unlink()
    sync_dir(root)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def verify_http(manifest, base_url):
    url = urllib.parse.urlsplit(base_url)
    require(url.scheme == 'http' and url.hostname == '127.0.0.1'
            and url.port is not None and url.path in ('', '/')
            and not url.query and not url.fragment and not url.username and not url.password,
            'Verification URL must be http://127.0.0.1:<port>')
    # Ignore shell HTTP proxies and reject redirects away from the loopback listener.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    routes = [(('/' if name == 'index.html' else '/' + name), item)
              for name, item in sorted(manifest['files'].items())]
    routes.append(('/__website_missing_' + uuid.uuid4().hex, None))
    for route, item in routes:
        request = urllib.request.Request(base_url.rstrip('/') + urllib.parse.quote(route, safe='/'),
                                         headers={'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache'})
        try:
            response = opener.open(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            data = response.read(MAX_BYTES + 1)
            if item is None:
                require(response.code == 404, 'Missing URL must return 404, not SPA content')
            else:
                require(response.code == 200 and len(data) == item['bytes']
                        and hashlib.sha256(data).hexdigest() == item['sha256'],
                        'HTTP checksum/status mismatch: ' + route)


def recover(root, base_url):
    journal = checked_path(root / '.pending.json')
    if not journal.exists():
        return False
    pending = json.loads(journal.read_text(encoding='utf-8'))
    require(set(pending) == {'previous', 'candidate'}, 'Invalid recovery journal')
    live = current_target(root)
    require(live in (pending['previous'], pending['candidate']), 'Current changed outside publisher; manual review needed')
    switch(root, pending['previous'])
    if pending['previous']:
        verify_http(release_manifest(root, pending['previous']), base_url)
    journal.unlink()
    sync_dir(root)
    return True


def activate(root, target, base_url):
    previous = current_target(root)
    manifest = release_manifest(root, target)
    write_json(root / '.pending.json', {'previous': previous, 'candidate': target})
    try:
        switch(root, target)
        verify_http(manifest, base_url)
        (root / '.pending.json').unlink()
        sync_dir(root)
    except BaseException:
        # Also restore on SIGTERM / Ctrl-C. SIGKILL or power loss is recovered on
        # the next command using the durable journal, without mixing file versions.
        recover(root, base_url)
        raise
    return manifest


def publish(root, source_value, version, base_url):
    require(VERSION.fullmatch(version), 'Version must use letters, numbers, underscore or hyphen')
    source = checked_path(source_value)
    require(source.is_dir(), 'Source is not a directory')
    require(source != root and root not in source.parents and source not in root.parents,
            'Source and website root must be separate trees')
    files = inventory(source, allow_readme=True)
    target = root / 'releases' / version
    require(not os.path.lexists(str(target)), 'Release already exists; use a new version or rollback')
    temporary = root / 'releases' / ('.stage-' + uuid.uuid4().hex)
    temporary.mkdir(mode=0o755)
    os.chmod(str(temporary), 0o755)
    try:
        public = temporary / 'public'
        public.mkdir(mode=0o755)
        for name, item in sorted(files.items()):
            original = checked_path(source / name)
            destination = public / name
            destination.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            shutil.copyfile(str(original), str(destination))
            os.chmod(str(destination), 0o644)
            with open(str(destination), 'rb') as stream:
                os.fsync(stream.fileno())
        require(inventory(public) == files, 'Source changed while copying')
        manifest = {'version': version, 'files': files}
        write_json(temporary / 'manifest.json', manifest)
        for directory, _, _ in os.walk(str(public), topdown=False):
            # A deploy user's restrictive umask must not make static directories
            # unreadable to the existing Nginx worker account.
            os.chmod(directory, 0o755)
            sync_dir(Path(directory))
        os.rename(str(temporary), str(target))
        sync_dir(target.parent)
    finally:
        # Only this invocation's staging directory may be deleted. Historical
        # releases, current, and any unrelated directory are never pruned.
        if temporary.exists():
            shutil.rmtree(str(temporary))
    return activate(root, 'releases/' + version + '/public', base_url)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command')
    for name in ('publish', 'rollback', 'verify', 'recover'):
        command = commands.add_parser(name)
        command.add_argument('--root', required=True)
        command.add_argument('--base-url', default='http://127.0.0.1:3080')
        if name in ('publish', 'rollback'):
            command.add_argument('--version', required=True)
        if name == 'publish':
            command.add_argument('--source', required=True)
    args = parser.parse_args()
    require(args.command is not None, 'Choose publish, rollback, verify or recover')
    with locked_root(args.root) as root:
        recovered = recover(root, args.base_url)
        if args.command == 'recover':
            print(json.dumps({'recovered': recovered}))
            return
        if args.command == 'publish':
            manifest = publish(root, args.source, args.version, args.base_url)
        elif args.command == 'rollback':
            require(VERSION.fullmatch(args.version), 'Invalid rollback version')
            manifest = activate(root, 'releases/' + args.version + '/public', args.base_url)
        else:
            target = current_target(root)
            require(target is not None, 'No release is active')
            manifest = release_manifest(root, target)
            verify_http(manifest, args.base_url)
        print(json.dumps({'version': manifest['version'], 'files': len(manifest['files']),
                          'verified': True, 'recovered_previous_interruption': recovered}))


def interrupted(signum, frame):
    raise RuntimeError('Interrupted by signal ' + str(signum))


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except (Exception, KeyboardInterrupt) as error:
        print('WEBSITE_PUBLISH_FAILED: ' + str(error), file=sys.stderr)
        sys.exit(1)
