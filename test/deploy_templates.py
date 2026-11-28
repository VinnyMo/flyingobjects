"""Validate generated virtual hosts and service in a temporary directory on Ubuntu."""
from pathlib import Path
import re
import subprocess
import tempfile

source = (Path(__file__).resolve().parents[1] / "scripts/deploy.sh").read_text()
with tempfile.TemporaryDirectory() as fixture:
    root = Path(fixture)
    values = dict(marker="# test", domain="localhost", port="14763", cert=fixture,
                  challenge=fixture, app="flyingobjects", base=fixture)

    def render(template):
        return re.sub(r"(?<!\\)\$(\w+)", lambda m: values[m[1]], template).replace(r"\$", "$")

    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                    "-days", "1", "-subj", "/CN=localhost", "-out", str(root/"fullchain.pem"),
                    "-keyout", str(root/"privkey.pem")], stderr=subprocess.DEVNULL, check=True)
    blocks = re.findall(r"<<NGINX\n(.+?)\nNGINX", source, re.S)
    assert len(blocks) == 2
    virtual_hosts = render("\n".join(blocks))
    virtual_hosts = re.sub(r"(?<=listen )80\b", "18080", virtual_hosts)
    virtual_hosts = re.sub(r"(?<=listen )443\b", "18443", virtual_hosts)
    virtual_hosts = virtual_hosts.replace("[::]:80;", "[::]:18080;").replace("[::]:443 ssl", "[::]:18443 ssl")
    config = root/"nginx.conf"
    config.write_text(f"error_log stderr; pid {root}/pid; events {{}} http {{ access_log off;\n"
                      + "\n".join(f"{name}_temp_path {root}/{name};" for name in
                                  ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
                      + "\n" + virtual_hosts + "\n}")
    subprocess.run(["nginx", "-t", "-p", fixture, "-c", str(config), "-e", "stderr"], check=True)
    unit = root/"flyingobjects.service"
    unit.write_text(render(re.search(r"<<UNIT\n(.+?)\nUNIT", source, re.S)[1]))
    subprocess.run(["systemd-analyze", "verify", str(unit)], check=True)
