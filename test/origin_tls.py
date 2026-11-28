"""Exercise deployment readiness against real TLS handshakes during a leaf rotation."""
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
import threading

script = (Path(__file__).resolve().parents[1] / "scripts/deploy.sh").read_text()
function = script.split("wait_for_origin_tls() {", 1)[1].split("\nTLS_READY\n}", 1)[0]
shell = "wait_for_origin_tls() {" + function + '\nTLS_READY\n}\nwait_for_origin_tls "$@"'

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    contexts = []
    for index, host in enumerate(["default.invalid", "site.invalid", "site.invalid"]):
        cert = root / f"{index}.pem"
        key = root / f"{index}.key"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                        "-days", "1", "-subj", f"/CN={host}-{index}", "-addext",
                        f"subjectAltName=DNS:{host}", "-out", cert, "-keyout", key],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert, key)
        contexts.append(context)
    bundle = root / "trust.pem"
    bundle.write_bytes(b"".join((root / f"{i}.pem").read_bytes() for i in range(3)))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        listener.settimeout(0.1)
        stop = threading.Event()
        sequence = iter([0, 1, 2])
        observed = []
        def serve():
            while not stop.is_set():
                try:
                    conn, _ = listener.accept()
                except TimeoutError:
                    continue
                index = next(sequence, 2)
                observed.append(index)
                with conn:
                    try:
                        contexts[index].wrap_socket(conn, server_side=True).close()
                    except ssl.SSLError:
                        pass
        worker = threading.Thread(target=serve)
        worker.start()
        def probe(host, timeout):
            return subprocess.run(["bash", "-c", shell, "probe", host,
                                   str(listener.getsockname()[1]), root / "2.pem", timeout],
                                  timeout=6, capture_output=True, text=True,
                                  env={**os.environ, "SSL_CERT_FILE": str(bundle)})
        try:
            ready = probe("site.invalid", "3")
            assert ready.returncode == 0, ready.stderr
            assert observed == [0, 1, 2], observed
            mismatch = probe("wrong.invalid", "0.3")
            assert mismatch.returncode != 0 and "Hostname mismatch" in mismatch.stderr, mismatch.stderr
        finally:
            stop.set()
            worker.join()
print("Origin TLS readiness passed for delayed activation and persistent SNI mismatch.")
