"""Run the acceptance suites against fresh SQLite files on loopback only."""
import argparse
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable
SUITES = ("b1", "mock", "live", "smoke", "b3", "cases", "browser", "extra", "bench")


def run(name, out):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    directory = Path(tempfile.mkdtemp(prefix="phase1-", dir=out))
    db = str(directory / "test.db")
    env = dict(os.environ, HOST="127.0.0.1", PORT=str(port), DB_PATH=db, B3_DB_PATH=db,
               FRONTEND_DIR=str(ROOT / "frontend/dist"), B3_EVIDENCE_DIR=str(directory),
               B3_AUDIT_SAMPLE=str(directory / "audit.json"), B3_BASE_URL=url, PHASE1_URL=url,
               DEMO_PASSWORD="123456", APP_MODE="DEMO", SEED_ON_START="1", PYTHONUTF8="1",
               NO_PROXY="127.0.0.1,localhost")
    for key in ("REPORT_JSON", "LIVE_TEST_URL"):
        env.pop(key, None)
    if name == "live":
        env["LIVE_TEST_URL"] = url
    cmd = {
        "b1": [PY, "-m", "pytest", "tests", "-q"],
        "smoke": [PY, "-m", "scripts.smoke_e2e", url],
        "live": ["node", "--test", "frontend/tests/mvpFlows.test.js"],
        "mock": ["node", "--test", "frontend/tests/mvpFlows.test.js"],
        "b3": [PY, "-m", "pytest", "tests_b3/test_b3_integration.py", "-q"],
        "browser": ["node", "tests_b3/browser_e2e_evidence.mjs", url],
        "bench": [PY, "tests_b3/benchmark_nfr.py", url],
        "extra": ["node", "tests_b3/phase1.mjs", url],
        "cases": [PY, "tests_b3/phase1.py", url],
    }[name]
    print(name, directory, flush=True)
    server = test = None
    with (directory / "server.txt").open("wb") as log, (out / (name + ".txt")).open("xb") as results:
        def start():
            nonlocal server
            server = subprocess.Popen([PY, "run.py"], cwd=ROOT / "backend", env=env,
                                      stdout=log, stderr=log)
            for _ in range(75):
                if server.poll() is not None:
                    raise RuntimeError("Server failed. See server.txt")
                try:
                    with urllib.request.urlopen(url + "/api/health", timeout=1) as response:
                        if response.status == 200:
                            return
                except OSError:
                    time.sleep(.2)
            raise TimeoutError("No health response")

        def stop():
            if server and server.poll() is None:
                server.terminate()
                server.wait(timeout=10)

        try:
            if name not in ("b1", "mock"):
                start()
            test = subprocess.Popen(cmd, cwd=ROOT / "backend" if name in ("smoke", "b1") else ROOT,
                                    env=env, stdout=results, stderr=subprocess.STDOUT)
            deadline = time.monotonic() + 300
            restarted = False
            while test.poll() is None:
                if time.monotonic() > deadline:
                    raise TimeoutError(name)
                if name == "extra" and not restarted:
                    if (directory / "stop.request").exists():
                        stop()
                    if (directory / "start.request").exists():
                        start()
                        restarted = True
                time.sleep(.1)
            print(name, "exit", test.returncode, flush=True)
            return test.returncode
        finally:
            if test and test.poll() is None:
                test.terminate()
                test.wait()
            stop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("suite", nargs="*", default=list(SUITES))
    args = parser.parse_args()
    if not set(args.suite).issubset(SUITES):
        parser.error(str(SUITES))
    output = Path(tempfile.mkdtemp(prefix="bhpc-"))
    print("Logs:", output, flush=True)
    codes = [run(name, output) for name in args.suite]
    sys.exit(int(any(codes)))
