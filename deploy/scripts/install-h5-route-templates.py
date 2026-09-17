#!/usr/bin/env python3
"""Install the Lumio H5 detail-route rules without replacing site configuration."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import uuid

LEGACY_BLOCK = """    # Lumio dynamic route templates: keep SSR HTML consistent with the requested screen.
    location ~ ^/(artist|pool|shop)/[^/.]+/?$ {
        try_files $uri /$1/[id].html =404;
    }

"""
BLOCK = """    # Lumio dynamic route templates: keep SSR HTML consistent with the requested screen.
    location ~ ^/(artist|pool|shop|draw|event|topic|u|post)/[^/.]+/?$ {
        try_files $uri /$1/[id].html =404;
    }
    location ~ ^/legal/[^/.]+/?$ {
        try_files $uri /legal/[doc].html =404;
    }

"""
MARKER = "# Lumio dynamic route templates:"


def render(original):
    if MARKER in original:
        if original.count(MARKER) == 1:
            if BLOCK in original:
                return original
            if LEGACY_BLOCK in original:
                return original.replace(LEGACY_BLOCK, BLOCK, 1)
        raise ValueError("Existing dynamic-route block differs; review it manually")
    anchor = "    location / {"
    if original.count(anchor) != 1:
        raise ValueError("Expected exactly one Lumio fallback location; no changes made")
    return original.replace(anchor, BLOCK + anchor, 1)


def atomic_write(path, content, metadata):
    descriptor, temporary = tempfile.mkstemp(prefix=".lumio-routes-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w") as file:
            file.write(content)
            file.flush()
            os.fsync(file.fileno())
        os.chmod(temporary, metadata.st_mode & 0o7777)
        # The CLI runs as root; tests keep their own uid/gid.
        os.chown(temporary, metadata.st_uid, metadata.st_gid)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def install(path, run):
    original = path.read_text()
    updated = render(original)
    if updated == original:
        run(["nginx", "-t"])
        return None
    metadata = path.stat()
    backup = path.with_name(path.name + ".before-routes-" + uuid.uuid4().hex)
    shutil.copy2(path, backup)
    atomic_write(path, updated, metadata)
    try:
        run(["nginx", "-t"])
        run(["systemctl", "reload", "nginx"])
    except Exception:
        atomic_write(path, original, metadata)
        # A rejected reload keeps the old workers; reload the restored file as well.
        try:
            run(["nginx", "-t"])
            run(["systemctl", "reload", "nginx"])
        except Exception:
            pass
        raise RuntimeError("Validation/reload failed; original file restored. Check nginx status.") from None
    return backup


def main():
    if os.geteuid() != 0:
        raise SystemExit("Run this command in the server root terminal; deploy has no sudo permission.")
    path = Path("/etc/nginx/conf.d/lumio-mobile.conf")
    backup = install(path, lambda args: subprocess.run(args, check=True))
    print("Lumio dynamic routes installed; backup: " + str(backup) if backup else "Lumio dynamic routes already installed; nginx configuration valid.")


if __name__ == "__main__":
    main()
