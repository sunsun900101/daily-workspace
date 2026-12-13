#!/usr/bin/env python3
"""A dependency-free development server, bound only to this computer."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from functools import partial
import argparse

parser = argparse.ArgumentParser(description='Serve Daily Workspace locally.')
parser.add_argument('--port', type=int, default=5173)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

try:
    server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(Handler, directory=str(root)))
except OSError as error:
    raise SystemExit(f'Could not start on port {args.port}: {error}. Try --port 5174.')
print(f'Daily Workspace is ready at http://127.0.0.1:{args.port}', flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    server.server_close()
