#!/usr/bin/env python3
"""Lumio deployment disk guard. Python 3.6+, no credentials in diagnostics."""
import argparse
import calendar
from datetime import datetime
import re
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import time

GIB = 1024 ** 3
MIN_INODES = 10000


def run(args):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            universal_newlines=True, timeout=300)
    if result.returncode:
        raise RuntimeError('DEPENDENCY_COMMAND_FAILED:' + args[0])
    return result.stdout


def inspect(kind, ids):
    return json.loads(run(['docker', kind, 'inspect'] + ids)) if ids else []


def available(path):
    stat = os.statvfs(str(path))
    return {'bytes': stat.f_bavail * stat.f_frsize, 'inodes': stat.f_favail}


def enough(paths, required):
    return all(s['bytes'] >= required and s['inodes'] >= MIN_INODES
               for s in (available(p) for p in paths))


def created_key(image):
    value = image['Created']
    match = re.fullmatch(r'(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(Z|[+-]\d\d:\d\d)', value)
    if not match:
        raise RuntimeError('INVALID_IMAGE_TIMESTAMP')
    stamp = calendar.timegm(datetime.strptime(match.group(1), '%Y-%m-%dT%H:%M:%S').timetuple())
    zone = match.group(3)
    offset = 0 if zone == 'Z' else (int(zone[1:3]) * 60 + int(zone[4:6])) * 60 * (1 if zone[0] == '+' else -1)
    return (stamp - offset + float(match.group(2) or 0), image['Id'])


def image_candidates(images, containers, project):
    """Only labeled Lumio images; keep all container references, tags and 2 fallbacks."""
    used = set(c['Image'] for c in containers)
    candidates = []
    for service in ('api', 'admin'):
        owned = []
        for image in images:
            labels = image.get('Config', {}).get('Labels') or {}
            if (labels.get('io.lumio.application') == 'lumio'
                    and labels.get('io.lumio.component') == service
                    and labels.get('com.docker.compose.project') == project
                    and labels.get('com.docker.compose.service') == service):
                owned.append(image)
        previous = [i for i in owned if i['Id'] not in used and not i.get('RepoTags')]
        previous.sort(key=created_key, reverse=True)
        candidates.extend(previous[2:])
    return sorted(candidates, key=created_key)


def managed_project(containers, api_root):
    config = str(Path(api_root) / 'infra/docker/docker-compose.prod.yml')
    projects = set()
    for container in containers:
        labels = container.get('Config', {}).get('Labels') or {}
        if (config in labels.get('com.docker.compose.project.config_files', '').split(',')
                and labels.get('com.docker.compose.service') in ('api', 'admin')):
            projects.add(labels.get('com.docker.compose.project'))
    return next(iter(projects)) if len(projects) == 1 else None


def guard(path, required, api_root=None):
    paths = [path]
    if api_root:
        docker_root = run(['docker', 'info', '--format', '{{.DockerRootDir}}']).strip()
        # The deployment user may not traverse DockerRootDir; its nearest readable
        # ancestor on the same mount is insufficient, so query the mount via df.
        mount = run(['df', '-P', docker_root]).splitlines()[-1].split()[-1]
        paths.append(mount)
    before = [available(p) for p in paths]
    actions = []
    if not enough(paths, required) and api_root:
        run(['docker', 'builder', 'prune', '--force', '--filter', 'until=1h'])
        actions.append('unused_build_cache_older_than_1h')
        if not enough(paths, required):
            containers = inspect('container', run(['docker', 'ps', '-aq']).split())
            project = managed_project(containers, api_root)
            if project:
                images = inspect('image', list(dict.fromkeys(run(['docker', 'image', 'ls', '-q', '--no-trunc']).split())))
                for image in image_candidates(images, containers, project):
                    if enough(paths, required):
                        break
                    # Never --force. A new tag/container created after the snapshot
                    # must keep the image; recheck immediately before removal.
                    current = inspect('image', [image['Id']])[0]
                    if current.get('RepoTags'):
                        continue
                    result = subprocess.run(['docker', 'image', 'rm', image['Id']],
                                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    if result.returncode == 0:
                        actions.append('unused_labeled_image:' + image['Id'])
                run(['docker', 'builder', 'prune', '--force', '--filter', 'until=1h'])
    after = [available(p) for p in paths]
    print(json.dumps({'stage': 'disk-preflight', 'requiredBytes': required,
                      'minimumFreeInodes': MIN_INODES, 'before': before,
                      'after': after, 'cleanup': actions}), flush=True)
    if not enough(paths, required):
        raise RuntimeError('INSUFFICIENT_DEPLOYMENT_SPACE')


def host_lock():
    directory = Path.home() / '.cache/lumio-deploy'
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.is_symlink():
        raise RuntimeError('UNSAFE_DEPLOYMENT_STATE')
    os.chmod(str(directory), 0o700)
    if (directory / 'host.lock').is_symlink():
        raise RuntimeError('UNSAFE_DEPLOYMENT_STATE')
    lock = open(str(directory / 'host.lock'), 'a')
    deadline = time.monotonic() + 900
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.monotonic() >= deadline:
                lock.close()
                raise RuntimeError('ANOTHER_DEPLOYMENT_IS_RUNNING')
            time.sleep(1)
    return lock


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['check-api', 'build-api'])
    parser.add_argument('path')
    parser.add_argument('--revision')
    parser.add_argument('--required-gib', type=int, default=4)
    args = parser.parse_args()
    path = Path(args.path).resolve()
    if not path.is_dir() or str(path) in ('/', str(Path.home())) or not 2 <= args.required_gib <= 100:
        raise RuntimeError('INVALID_DEPLOYMENT_ARGUMENT')
    if args.mode == 'build-api' and not re.fullmatch(r'[a-f0-9]{40}', args.revision or ''):
        raise RuntimeError('INVALID_REVISION')
    with host_lock():
        guard(str(path), args.required_gib * GIB, str(path))
        if args.mode == 'build-api':
            subprocess.check_call(['bash', 'deploy/scripts/ensure-prod-env.sh', str(path)], cwd=str(path))
            command = ('set -euo pipefail; set -a; . ./.env; set +a; '
                       'export LUMIO_DEPLOY_REVISION="$1"; '
                       'exec docker compose --parallel 1 --env-file .env '
                       '-f infra/docker/docker-compose.prod.yml up -d --build --wait --wait-timeout 120')
            subprocess.check_call(['bash', '-c', command, 'lumio-deploy', args.revision], cwd=str(path))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        allowed = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        print('DEPLOYMENT_GUARD_FAILED:' + allowed, file=sys.stderr)
        sys.exit(1)
