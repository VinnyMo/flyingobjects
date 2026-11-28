"""Exercise the deployed API location directives against a temporary unprivileged origin."""
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import threading
import time

class Echo(BaseHTTPRequestHandler):
    def do_POST(self):
        size = len(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(str(size).encode())
    def log_message(self, *_):
        pass

with tempfile.TemporaryDirectory() as directory, ThreadingHTTPServer(("127.0.0.1", 0), Echo) as upstream:
    root = Path(directory)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    source = Path("scripts/deploy.sh").read_text()
    block = re.search(r"    location /api/ \{.*?\n    \}", source, re.S)[0]
    block = block.replace("$port", str(upstream.server_port))
    conf = f"""daemon off; pid {root}/pid; error_log {root}/errors;
events {{}}
http {{
access_log off;
client_body_temp_path {root}/body;
proxy_temp_path {root}/proxy;
fastcgi_temp_path {root}/fastcgi;
uwsgi_temp_path {root}/uwsgi;
scgi_temp_path {root}/scgi;
limit_req_zone $binary_remote_addr zone=flyingobjects_api_requests:1m rate=30r/s;
limit_conn_zone $binary_remote_addr zone=flyingobjects_api_connections:1m;
server {{ listen 127.0.0.1:{port}; {block} }}
}}"""
    (root/"nginx.conf").write_text(conf)
    proc = subprocess.Popen([shutil.which("nginx") or "/usr/sbin/nginx", "-p", directory, "-c", str(root/"nginx.conf")])
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError((root/"errors").read_text())
            try:
                with socket.create_connection(("127.0.0.1", port)):
                    break
            except ConnectionRefusedError:
                time.sleep(.02)
        for path, expected in [("submissions", 200), ("session", 413)]:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            conn.request("POST", "/api/alpha/"+path, body=b"x"*16384)
            res = conn.getresponse()
            assert res.status == expected, (path,res.status)
            payload = res.read()
            if expected == 200:
                assert payload == b"16384", payload
            conn.close()
        print("PASS isolated Nginx submission forwarding and per-route upload limit")
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        upstream.shutdown()
