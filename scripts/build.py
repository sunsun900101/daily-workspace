#!/usr/bin/env python3
"""Create a static Pages artifact from an explicit list of public assets."""
from pathlib import Path
import shutil

root = Path(__file__).resolve().parent.parent
output = root / 'dist'
def ignore_removed_metadata(function, path, error):
    if not isinstance(error[1], FileNotFoundError):
        raise error[1]

if output.exists():
    shutil.rmtree(output, onerror=ignore_removed_metadata)
output.mkdir()
shutil.copyfile(root / 'index.html', output / 'index.html')
for directory, suffixes in {
    'styles': {'.css'}, 'scripts': {'.js'}, 'images': {'.svg', '.png', '.jpg', '.webp'},
    'fonts': {'.ttf', '.woff', '.woff2', '.txt'}, 'vendor': {'.js', '.md', ''},
}.items():
    for source in (root / directory).rglob('*'):
        if not source.is_file() or source.is_symlink() or any(part.startswith('.') for part in source.relative_to(root).parts):
            continue
        if source.suffix not in suffixes:
            continue
        destination = output / source.relative_to(root)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
(output / '.nojekyll').touch()
# Removable macOS volumes may create AppleDouble metadata even for new files.
for metadata in output.rglob('._*'):
    if metadata.is_file():
        metadata.unlink(missing_ok=True)
print(f'Built {sum(p.is_file() for p in output.rglob("*"))} public files in dist/.')
