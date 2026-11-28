"""Check the deploy script's Nginx and systemd templates on disposable loopback ports."""
from http.client import HTTPSConnection
from pathlib import Path
import re
import socket
import ssl
import subprocess
import tempfile
import time


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


source = (Path(__file__).resolve().parents[1] / "scripts/deploy.sh").read_text()
with tempfile.TemporaryDirectory() as fixture:
    root = Path(fixture)
    http_port, https_port, backend_port = (free_port() for _ in range(3))
    values = dict(marker="# test", domain="localhost", port=str(backend_port), cert=fixture,
                  challenge=fixture, app="flyingobjects", base=fixture)

    def render(template):
        return re.sub(r"(?<!\\)\$(\w+)", lambda m: values[m[1]], template).replace(r"\$", "$")

    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
                    "-out", str(root/"fullchain.pem"), "-keyout", str(root/"privkey.pem")],
                   stderr=subprocess.DEVNULL, check=True)
    blocks = re.findall(r"<<NGINX\n(.+?)\nNGINX", source, re.S)
    assert len(blocks) == 2
    virtual_hosts = render("\n".join(blocks))
    virtual_hosts = virtual_hosts.replace("listen 80;", f"listen 127.0.0.1:{http_port};")
    virtual_hosts = virtual_hosts.replace("listen 443 ssl;", f"listen 127.0.0.1:{https_port} ssl;")
    virtual_hosts = virtual_hosts.replace("listen [::]:80;", "").replace("listen [::]:443 ssl;", "")
    config = root/"nginx.conf"
    config.write_text(f"error_log {root}/errors; pid {root}/pid; events {{}} http {{ access_log off;\n"
                      + "\n".join(f"{name}_temp_path {root}/{name};" for name in
                                  ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
                      + "\nopen_file_cache max=100 inactive=20s; open_file_cache_valid 30s; open_file_cache_min_uses 2; open_file_cache_errors on;\n"
                      + "\nadd_header X-Parent-Policy inherited always;\n"
                      + f"server {{ listen 127.0.0.1:{backend_port}; location / {{ add_header X-Fixture origin; return 200 'ok'; }} }}\n"
                      + virtual_hosts + "\n}")
    nginx = ["nginx", "-p", fixture, "-c", str(config), "-e", "stderr"]
    subprocess.run(nginx + ["-t"], check=True)
    with subprocess.Popen(nginx + ["-g", "daemon off; master_process off;"]) as process:
        try:
            for _ in range(50):
                try:
                    with socket.create_connection(("127.0.0.1", http_port), timeout=1):
                        break
                except OSError:
                    time.sleep(0.05)
            ctx = ssl.create_default_context(cafile=str(root/"fullchain.pem"))
            client = HTTPSConnection("127.0.0.1", https_port, timeout=3, context=ctx)
            for name in ("previous", "candidate"):
                dist = root / name / "dist"
                dist.mkdir(parents=True)
                (dist / "index.html").write_text(name)
            current = root / "current"
            current.symlink_to(root / "previous")

            def homepage(sequence):
                client.request("GET", f"/?deployment={sequence}")
                reply = client.getresponse()
                assert reply.status == 200
                return reply.read().decode()

            for n in range(4):
                assert homepage(n) == "previous"
            staged = root / "next"
            staged.symlink_to(root / "candidate")
            staged.replace(current)
            assert homepage(4) == "candidate", "old index served after release switch"
            staged.symlink_to(root / "previous")
            staged.replace(current)
            assert homepage(5) == "previous", "candidate still served after rollback"
            responses = set()
            for _ in range(200):
                client.request("GET", "/api/health")
                response = client.getresponse()
                response.read()
                assert response.getheader("X-Parent-Policy") == "inherited"
                responses.add(response.status)
                if 429 in responses:
                    break
            client.close()
            assert responses == {200, 429}, responses
        finally:
            process.terminate()
    unit = root/"flyingobjects.service"
    unit.write_text(render(re.search(r"<<UNIT\n(.+?)\nUNIT", source, re.S)[1]))
    subprocess.run(["systemd-analyze", "verify", str(unit)], check=True)
