#!/usr/bin/env python3
"""Staged, manifest-verified H5 publication and durable file-level recovery (Python 3.6+)."""
import argparse
import contextlib
import errno
import fcntl
import hashlib
from html.parser import HTMLParser
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import time
import tarfile
import urllib.parse
import urllib.request
import uuid

MAX_BYTES = 512 * 1024 * 1024
MAX_FILES = 10000
MANIFEST = 'lumio-artifact.json'
REVISION = re.compile(r'^[a-f0-9]{40}$')
TOKEN = re.compile(r'^[0-9]+-[0-9]+$')
ALLOWED = {'.html', '.js', '.css', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.json', '.mp3', '.mp4', '.webm'}


def digest(path):
    value = hashlib.sha256()
    with open(str(path), 'rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def safe_name(value):
    if not isinstance(value, str) or not value or len(value) > 500:
        raise RuntimeError('INVALID_ARTIFACT_PATH')
    parts = PurePosixPath(value).parts
    # Expo exports route metadata and fingerprinted dependencies under .pnpm.
    # Permit only these two known dot paths; secrets and arbitrary dotfiles stay rejected.
    hidden = any(p.startswith('.') and not (
        value == '_expo/.routes.json' or
        (p == '.pnpm' and index == 2 and parts[:2] == ('assets', '__node_modules'))
    ) for index, p in enumerate(parts))
    if (value != '/'.join(parts) or PurePosixPath(value).is_absolute()
            or any(p in ('.', '..') for p in parts) or hidden
            or '\\' in value or any(ord(c) < 32 for c in value)):
        raise RuntimeError('INVALID_ARTIFACT_PATH')
    if value != 'deploy-version.txt' and PurePosixPath(value).suffix.lower() not in ALLOWED:
        raise RuntimeError('UNEXPECTED_ARTIFACT_FILE')
    return value


def immutable(name):
    return name != '_expo/.routes.json' and name.split('/')[0] in ('assets', '_expo')


def secure_path(root, name):
    safe_name(name)
    path = root
    for part in PurePosixPath(name).parts:
        path = path / part
        if path.is_symlink():
            raise RuntimeError('SYMLINK_IN_DEPLOYMENT_TREE')
    return path


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.parent / ('tmp-' + uuid.uuid4().hex)
    try:
        with open(str(temporary), 'w') as file:
            json.dump(value, file, sort_keys=True)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(str(temporary), 0o600)
        os.replace(str(temporary), str(path))
        fsync_dir(path.parent)
    finally:
        if temporary.exists():
            temporary.unlink()


def fsync_dir(path):
    fd = os.open(str(path), os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def atomic_copy(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.parent / ('.lumio-copy-' + uuid.uuid4().hex)
    try:
        try:
            os.link(str(source), str(temporary))
        except OSError as error:
            if error.errno != errno.EXDEV:
                raise
            shutil.copyfile(str(source), str(temporary))
        os.chmod(str(temporary), stat.S_IMODE(source.stat().st_mode))
        with open(str(temporary), 'rb') as file:
            os.fsync(file.fileno())
        os.replace(str(temporary), str(target))
        fsync_dir(target.parent)
    finally:
        if temporary.exists():
            temporary.unlink()


class Resources(HTMLParser):
    def __init__(self):
        HTMLParser.__init__(self)
        self.paths = set()

    def handle_starttag(self, tag, attributes):
        for key, value in attributes:
            if key not in ('src', 'href') or not value:
                continue
            url = urllib.parse.urlsplit(value)
            if not url.scheme and not url.netloc and url.path.startswith(('/assets/', '/_expo/')):
                self.paths.add(safe_name(urllib.parse.unquote(url.path[1:])))


def read_manifest(value, revision):
    if not REVISION.fullmatch(revision) or not isinstance(value, dict) or value.get('revision') != revision or set(value) != {'revision', 'files'}:
        raise RuntimeError('ARTIFACT_REVISION_MISMATCH')
    files = value['files']
    if not isinstance(files, dict) or not 1 <= len(files) <= MAX_FILES:
        raise RuntimeError('INVALID_ARTIFACT_MANIFEST')
    total = 0
    for name, item in files.items():
        safe_name(name)
        if (not isinstance(item, dict) or set(item) != {'bytes', 'sha256'}
                or type(item['bytes']) is not int or not 0 < item['bytes'] <= MAX_BYTES
                or not isinstance(item['sha256'], str) or not re.fullmatch(r'[a-f0-9]{64}', item['sha256'])):
            raise RuntimeError('INVALID_ARTIFACT_MANIFEST')
        if immutable(name) and not re.search(r'[a-f0-9]{16,}', PurePosixPath(name).name):
            raise RuntimeError('ASSET_PATH_MUST_HAVE_FINGERPRINT')
        total += item['bytes']
    if total > MAX_BYTES or not {'index.html', 'profile/edit.html', 'deploy-version.txt'} <= set(files):
        raise RuntimeError('INCOMPLETE_ARTIFACT')
    return value


def validate_tree(directory, manifest):
    for name, item in manifest['files'].items():
        path = secure_path(directory, name)
        if not path.is_file() or path.stat().st_size != item['bytes'] or digest(path) != item['sha256']:
            raise RuntimeError('ARTIFACT_CHECKSUM_MISMATCH')
        if name.endswith('.html'):
            parser = Resources()
            parser.feed(path.read_text(encoding='utf-8'))
            if not parser.paths <= set(manifest['files']):
                raise RuntimeError('MISSING_HTML_RESOURCE')
    if (directory / 'deploy-version.txt').read_text().strip() != manifest['revision']:
        raise RuntimeError('ARTIFACT_REVISION_MISMATCH')


def pack(directory, revision, output):
    if not REVISION.fullmatch(revision):
        raise RuntimeError('INVALID_REVISION')
    files = {}
    for path in sorted(directory.rglob('*')):
        if path.is_symlink():
            raise RuntimeError('SYMLINK_IN_ARTIFACT')
        if path.is_file():
            name = safe_name(path.relative_to(directory).as_posix())
            files[name] = {'bytes': path.stat().st_size, 'sha256': digest(path)}
    manifest = read_manifest({'revision': revision, 'files': files}, revision)
    validate_tree(directory, manifest)
    with tarfile.open(str(output), 'w:gz') as archive:
        content = json.dumps(manifest, sort_keys=True).encode()
        info = tarfile.TarInfo(MANIFEST)
        info.size = len(content)
        info.mode = 0o600
        archive.addfile(info, io.BytesIO(content))
        for name in sorted(files):
            archive.add(str(directory / name), arcname=name, recursive=False)
    return manifest


def unpack(bundle, directory, revision):
    with tarfile.open(str(bundle), 'r:gz') as archive:
        first = archive.next()
        if not first or first.name != MANIFEST or not first.isfile() or first.size > 4 * 1024 * 1024:
            raise RuntimeError('INVALID_ARTIFACT_MANIFEST')
        manifest = read_manifest(json.load(archive.extractfile(first)), revision)
        seen = set()
        for member in archive:
            # tarfile iteration includes the first member even after next().
            if member is first:
                continue
            name = safe_name(member.name)
            if not member.isfile() or name in seen or name not in manifest['files'] or member.size != manifest['files'][name]['bytes']:
                raise RuntimeError('UNEXPECTED_ARCHIVE_MEMBER')
            seen.add(name)
            target = secure_path(directory, name)
            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as source, open(str(target), 'xb') as dest:
                shutil.copyfileobj(source, dest)
            os.chmod(str(target), 0o644)
        if seen != set(manifest['files']):
            raise RuntimeError('INCOMPLETE_ARTIFACT')
    validate_tree(directory, manifest)
    return manifest


def check_space(path, amount):
    vfs = os.statvfs(str(path))
    if vfs.f_bavail * vfs.f_frsize < amount or vfs.f_favail < 10000:
        raise RuntimeError('INSUFFICIENT_H5_STAGING_SPACE')


def state_dir(root):
    root = Path(root).resolve()
    if not root.is_dir() or str(root) in ('/', str(Path.home())):
        raise RuntimeError('INVALID_WEB_ROOT')
    base = Path.home() / '.cache/lumio-deploy'
    if base.is_symlink():
        raise RuntimeError('UNSAFE_DEPLOYMENT_STATE')
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(str(base), 0o700)
    directory = base / ('web-' + hashlib.sha256(str(root).encode()).hexdigest()[:20])
    if directory.is_symlink():
        raise RuntimeError('UNSAFE_DEPLOYMENT_STATE')
    directory.mkdir(mode=0o700, exist_ok=True)
    os.chmod(str(directory), 0o700)
    return directory


@contextlib.contextmanager
def lock_host(state):
    if (state.parent / 'host.lock').is_symlink():
        raise RuntimeError('UNSAFE_DEPLOYMENT_STATE')
    with open(str(state.parent / 'host.lock'), 'a') as lock:
        deadline = time.monotonic() + 900
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise RuntimeError('ANOTHER_DEPLOYMENT_IS_RUNNING')
                time.sleep(1)
        yield


def clean_private_state(state):
    protected = set()
    for name in ('pending.json', 'rollback.json'):
        path = state / name
        if path.exists():
            protected.add(json.loads(path.read_text()).get('backup'))
    cutoff = time.time() - 24 * 60 * 60
    for path in state.iterdir():
        if (path.name not in protected and not path.is_symlink() and path.is_dir()
                and re.match(r'^(backup|staged)-[a-f0-9]{32}$|^upload-[0-9]+-[0-9]+$', path.name)
                and path.stat().st_mtime < cutoff):
            shutil.rmtree(str(path))


def prepare(root, token, size):
    if not TOKEN.fullmatch(token) or not 0 < size <= MAX_BYTES:
        raise RuntimeError('INVALID_UPLOAD_ARGUMENT')
    state = state_dir(root)
    with lock_host(state):
        clean_private_state(state)
        check_space(root, 1024 ** 3 + size * 3)
        check_space(state, 1024 ** 3 + size * 3)
        upload = state / ('upload-' + token)
        if upload.exists():
            raise RuntimeError('UPLOAD_ALREADY_EXISTS')
        upload.mkdir(mode=0o700)
        atomic_json(upload / 'request.json', {'root': str(root), 'token': token})
    return upload / 'artifact.tgz'


def recover(root, state, journal_name='pending.json'):
    journal_file = state / journal_name
    if not journal_file.exists():
        return False
    journal = json.loads(journal_file.read_text())
    backup_name = journal['backup']
    if not re.match(r'^backup-[a-f0-9]{32}$', backup_name):
        raise RuntimeError('INVALID_RECOVERY_JOURNAL')
    backup = state / backup_name
    if backup.is_symlink():
        raise RuntimeError('INVALID_RECOVERY_BACKUP')
    # Validate the entire recovery set before changing even the first live file.
    for name, old in journal['old'].items():
        target = secure_path(root, name)
        if target.exists() and not target.is_file():
            raise RuntimeError('UNEXPECTED_LIVE_FILE_TYPE')
        if old is not None:
            original = secure_path(backup, name)
            if not original.is_file() or digest(original) != old:
                raise RuntimeError('INVALID_RECOVERY_BACKUP')
        current = digest(target) if target.exists() else None
        new = journal['next']['files'].get(name, {}).get('sha256')
        if current not in (old, new):
            raise RuntimeError('LIVE_FILE_CHANGED_OUTSIDE_DEPLOYMENT')
    restore_order = sorted(journal['old'], key=lambda name: (name == 'deploy-version.txt', name))
    for name in restore_order:
        old = journal['old'][name]
        target = secure_path(root, name)
        if old is None:
            if target.exists():
                target.unlink()
                fsync_dir(target.parent)
        else:
            original = secure_path(backup, name)
            if not original.is_file() or digest(original) != old:
                raise RuntimeError('INVALID_RECOVERY_BACKUP')
            atomic_copy(original, target)
    atomic_json(state / 'current.json', journal['previous'])
    journal_file.unlink()
    fsync_dir(state)
    return True


def verify_http(root, manifest, base):
    # Verify through Nginx, not merely by reading the upload directory.
    for name in ('index.html', 'profile/edit.html', 'deploy-version.txt'):
        route = '/' if name == 'index.html' else '/profile/edit' if name == 'profile/edit.html' else '/' + name
        with urllib.request.urlopen(base.rstrip('/') + route, timeout=20) as response:
            data = response.read(MAX_BYTES + 1)
            if response.status != 200 or hashlib.sha256(data).hexdigest() != manifest['files'][name]['sha256']:
                raise RuntimeError('LIVE_HTML_VERIFICATION_FAILED')
    for name in manifest['files']:
        if immutable(name):
            url = base.rstrip('/') + '/' + urllib.parse.quote(name, safe='/')
            with urllib.request.urlopen(url, timeout=20) as response:
                if response.status != 200 or hashlib.sha256(response.read(MAX_BYTES + 1)).hexdigest() != manifest['files'][name]['sha256']:
                    raise RuntimeError('LIVE_RESOURCE_VERIFICATION_FAILED')


def publish(root, state, bundle, revision, verify, hook=lambda stage: None):
    recover(root, state)
    check_space(root, 1024 ** 3 + MAX_BYTES)
    check_space(state, 1024 ** 3 + MAX_BYTES)
    stage = state / ('staged-' + uuid.uuid4().hex)
    stage.mkdir(mode=0o700)
    backup = state / ('backup-' + uuid.uuid4().hex)
    try:
        manifest = unpack(bundle, stage, revision)
        previous = json.loads((state / 'current.json').read_text()) if (state / 'current.json').exists() else None
        old_files = previous['files'] if previous else {}
        mutable = set(n for n in manifest['files'] if not immutable(n)) | set(n for n in old_files if not immutable(n))
        backup.mkdir(mode=0o700)
        old = {}
        # Validate and snapshot every mutable target before touching the live tree.
        for name in sorted(mutable):
            target = secure_path(root, name)
            if target.exists() and not target.is_file():
                raise RuntimeError('UNEXPECTED_LIVE_FILE_TYPE')
            if previous and name in old_files and (not target.exists() or digest(target) != old_files[name]['sha256']):
                raise RuntimeError('LIVE_FILE_CHANGED_OUTSIDE_DEPLOYMENT')
            old[name] = digest(target) if target.exists() else None
            if target.exists():
                atomic_copy(target, secure_path(backup, name))
        journal = {'revision': revision, 'backup': backup.name, 'old': old, 'previous': previous, 'next': manifest}
        atomic_json(state / 'pending.json', journal)
        hook('prepared')
        try:
            for name, item in manifest['files'].items():
                if immutable(name):
                    target = secure_path(root, name)
                    if target.exists():
                        if not target.is_file() or digest(target) != item['sha256']:
                            raise RuntimeError('IMMUTABLE_RESOURCE_COLLISION')
                    else:
                        atomic_copy(stage / name, target)
            hook('resources-installed')
            # The version marker is committed last. Pages are atomic individually;
            # both generations' immutable resources remain available throughout.
            for name in sorted(mutable - {'deploy-version.txt'}):
                target = secure_path(root, name)
                if name in manifest['files']:
                    atomic_copy(stage / name, target)
                elif target.exists():
                    target.unlink()
                    fsync_dir(target.parent)
                hook('page-installed')
            atomic_copy(stage / 'deploy-version.txt', root / 'deploy-version.txt')
            hook('version-installed')
            verify(root, manifest)
            atomic_json(state / 'current.json', manifest)
            os.replace(str(state / 'pending.json'), str(state / 'rollback.json'))
            fsync_dir(state)
            # Publication is committed; housekeeping must not report it as failed.
            try:
                clean_private_state(state)
            except OSError:
                print('H5_PRIVATE_CLEANUP_DEFERRED', file=sys.stderr)
            return manifest
        except Exception:
            recover(root, state)
            raise
    finally:
        shutil.rmtree(str(stage), ignore_errors=True)


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest='mode')
    pack_cmd = commands.add_parser('pack')
    pack_cmd.add_argument('root'); pack_cmd.add_argument('revision'); pack_cmd.add_argument('output')
    prepare_cmd = commands.add_parser('prepare')
    prepare_cmd.add_argument('root'); prepare_cmd.add_argument('token'); prepare_cmd.add_argument('size', type=int)
    publish_cmd = commands.add_parser('publish')
    publish_cmd.add_argument('root'); publish_cmd.add_argument('token'); publish_cmd.add_argument('revision')
    publish_cmd.add_argument('--base-url', default='http://127.0.0.1')
    recover_cmd = commands.add_parser('recover')
    recover_cmd.add_argument('root')
    rollback_cmd = commands.add_parser('rollback')
    rollback_cmd.add_argument('root')
    args = parser.parse_args()
    root = Path(args.root).resolve()
    if args.mode == 'pack':
        manifest = pack(root, args.revision, Path(args.output))
        print(json.dumps({'files': len(manifest['files']), 'revision': args.revision}))
        return
    if args.mode == 'prepare':
        print(str(prepare(root, args.token, args.size)))
        return
    state = state_dir(root)
    with lock_host(state):
        if args.mode in ('recover', 'rollback'):
            pending = recover(root, state)
            changed = pending or (args.mode == 'rollback' and recover(root, state, 'rollback.json'))
            print(json.dumps({'restored': bool(changed)}))
            return
        if args.mode != 'publish' or not TOKEN.fullmatch(args.token):
            raise RuntimeError('INVALID_PUBLISH_ARGUMENT')
        upload = state / ('upload-' + args.token)
        if upload.is_symlink() or json.loads((upload / 'request.json').read_text()) != {'root': str(root), 'token': args.token}:
            raise RuntimeError('INVALID_UPLOAD_STATE')
        try:
            result = publish(root, state, upload / 'artifact.tgz', args.revision,
                             lambda r, m: verify_http(r, m, args.base_url))
            print(json.dumps({'revision': result['revision'], 'files': len(result['files']), 'verified': True}))
        finally:
            shutil.rmtree(str(upload), ignore_errors=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        category = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        print('H5_PUBLISH_FAILED:' + category, file=sys.stderr)
        sys.exit(1)
