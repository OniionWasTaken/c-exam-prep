"""
Exam Prep - local study webapp.

A small Flask backend whose only real job is to compile and run C code that the
browser sends it.  A browser cannot run gcc, so everything that touches the
compiler lives here.

Run:  python app.py      then open http://127.0.0.1:5000

Course content is NOT in this file.  It lives in sections/<section>/*.json so
that adding another course means adding a folder, not editing Python.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid

from flask import Flask, jsonify, request, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SECTIONS_DIR = os.path.join(BASE_DIR, "sections")
PAGES_DIR = os.path.join(BASE_DIR, "pages")
STATIC_DIR = os.path.join(BASE_DIR, "static")
WEB_DIR = os.path.join(BASE_DIR, "web")

COMPILE_TIMEOUT = 20      # seconds given to gcc
RUN_TIMEOUT = 5           # seconds given to the compiled program
MAX_OUTPUT_CHARS = 20000  # stop a runaway printf loop from flooding the browser
MAX_CODE_CHARS = 100000

CFLAGS = ["-Wall", "-Wextra", "-std=c11"]

app = Flask(__name__, static_folder=None)


# --------------------------------------------------------------------------
# Finding gcc
# --------------------------------------------------------------------------

# Windows machines often have gcc installed but not on PATH (Code::Blocks and
# Dev-C++ both bundle MinGW).  Look in the usual places before giving up.
GCC_SEARCH_PATHS = [
    r"C:\Program Files\CodeBlocks\MinGW\bin\gcc.exe",
    r"C:\Program Files (x86)\CodeBlocks\MinGW\bin\gcc.exe",
    r"C:\MinGW\bin\gcc.exe",
    r"C:\mingw64\bin\gcc.exe",
    r"C:\msys64\mingw64\bin\gcc.exe",
    r"C:\TDM-GCC-64\bin\gcc.exe",
    r"C:\Program Files (x86)\Dev-Cpp\MinGW64\bin\gcc.exe",
    r"C:\Program Files\Dev-Cpp\MinGW64\bin\gcc.exe",
]


def find_gcc():
    """Return a usable path to gcc, or None."""
    env_gcc = os.environ.get("EXAMPREP_GCC")
    if env_gcc and os.path.isfile(env_gcc):
        return env_gcc

    on_path = shutil.which("gcc")
    if on_path:
        return on_path

    for candidate in GCC_SEARCH_PATHS:
        if os.path.isfile(candidate):
            return candidate
    return None


GCC = find_gcc()


def gcc_version():
    if not GCC:
        return None
    try:
        out = subprocess.run(
            [GCC, "--version"],
            capture_output=True, text=True, timeout=10,
        )
        return out.stdout.splitlines()[0] if out.stdout else "unknown"
    except Exception:
        return "unknown"


# --------------------------------------------------------------------------
# Output comparison
# --------------------------------------------------------------------------

def normalise(text):
    """
    Compare output the way a marker would: trailing spaces on a line and the
    Windows/Unix line-ending difference are not mistakes.  Everything else is
    compared exactly, including blank lines in the middle.
    """
    if text is None:
        return ""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [line.rstrip() for line in text.split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def clip(text):
    if text is None:
        return ""
    if len(text) > MAX_OUTPUT_CHARS:
        return text[:MAX_OUTPUT_CHARS] + "\n... [output truncated]"
    return text


# --------------------------------------------------------------------------
# Compile + run
# --------------------------------------------------------------------------

def compile_and_run(code, tests):
    """
    Write `code` to a temp .c file, compile it, then run it once per test case.

    Returns a dict the frontend can render directly.
    """
    if GCC is None:
        return {
            "ok": False,
            "stage": "setup",
            "message": "gcc was not found. See the README section 'Installing gcc'.",
            "compiler_output": "",
            "results": [],
        }

    if not code or not code.strip():
        return {
            "ok": False,
            "stage": "setup",
            "message": "There is no code to compile.",
            "compiler_output": "",
            "results": [],
        }

    if len(code) > MAX_CODE_CHARS:
        return {
            "ok": False,
            "stage": "setup",
            "message": "That program is too long.",
            "compiler_output": "",
            "results": [],
        }

    workdir = tempfile.mkdtemp(prefix="examprep_")
    src = os.path.join(workdir, "main.c")
    exe = os.path.join(workdir, "prog.exe" if os.name == "nt" else "prog")

    try:
        with open(src, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(code)

        try:
            build = subprocess.run(
                [GCC, *CFLAGS, src, "-o", exe, "-lm"],
                capture_output=True, text=True,
                timeout=COMPILE_TIMEOUT, cwd=workdir,
            )
        except subprocess.TimeoutExpired:
            return {
                "ok": False,
                "stage": "compile",
                "message": "The compiler took too long and was stopped.",
                "compiler_output": "",
                "results": [],
            }

        # gcc writes both errors and warnings to stderr.  Keep the temp path
        # out of the message so the student sees "main.c:7:5: error ..." and
        # not a wall of C:\Users\...\AppData\Local\Temp noise.
        compiler_output = (build.stderr or "").replace(src, "main.c").replace(
            src.replace("\\", "/"), "main.c"
        )

        if build.returncode != 0:
            return {
                "ok": False,
                "stage": "compile",
                "message": "The program did not compile.",
                "compiler_output": clip(compiler_output),
                "results": [],
            }

        results = []
        for index, test in enumerate(tests or []):
            stdin_data = test.get("stdin", "") or ""
            expected = test.get("expected_stdout", "")
            name = test.get("name") or "Test case %d" % (index + 1)

            try:
                run = subprocess.run(
                    [exe],
                    input=stdin_data,
                    capture_output=True, text=True,
                    timeout=RUN_TIMEOUT, cwd=workdir,
                )
                actual = run.stdout
                stderr = run.stderr
                exit_code = run.returncode
                timed_out = False
            except subprocess.TimeoutExpired as exc:
                actual = exc.stdout or ""
                if isinstance(actual, bytes):
                    actual = actual.decode("utf-8", "replace")
                stderr = "The program ran for more than %d seconds and was stopped. " \
                         "An endless loop is the usual cause." % RUN_TIMEOUT
                exit_code = None
                timed_out = True

            passed = (not timed_out) and normalise(actual) == normalise(expected)

            results.append({
                "name": name,
                "stdin": stdin_data,
                "expected": expected,
                "actual": clip(actual),
                "stderr": clip(stderr),
                "exit_code": exit_code,
                "timed_out": timed_out,
                "passed": passed,
            })

        all_passed = bool(results) and all(r["passed"] for r in results)
        return {
            "ok": True,
            "stage": "run",
            "message": "All test cases passed." if all_passed
                       else "Some test cases failed.",
            "compiler_output": clip(compiler_output),   # warnings, if any
            "all_passed": all_passed,
            "results": results,
        }

    finally:
        shutil.rmtree(workdir, ignore_errors=True)


# --------------------------------------------------------------------------
# Content loading
# --------------------------------------------------------------------------

def read_json(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def load_sections():
    index_path = os.path.join(SECTIONS_DIR, "sections.json")
    return read_json(index_path)["sections"]


def section_file(section_id, filename):
    """Resolve sections/<section_id>/<filename>, refusing anything outside."""
    safe_section = os.path.basename(section_id)
    safe_name = os.path.basename(filename)
    path = os.path.join(SECTIONS_DIR, safe_section, safe_name)
    if not os.path.isfile(path):
        return None
    return path


# --------------------------------------------------------------------------
# Routes - pages
# --------------------------------------------------------------------------

@app.route("/")
def page_home():
    return send_from_directory(PAGES_DIR, "index.html")


@app.route("/challenges")
def page_challenges():
    return send_from_directory(PAGES_DIR, "challenges.html")


@app.route("/tracing")
def page_tracing():
    return send_from_directory(PAGES_DIR, "tracing.html")


@app.route("/exam")
def page_exam():
    return send_from_directory(PAGES_DIR, "exam.html")


@app.route("/static/<path:filename>")
def static_files(filename):
    return send_from_directory(STATIC_DIR, filename)


# The hosted build, served locally so it can be checked before publishing.
@app.route("/web/")
@app.route("/web/<path:filename>")
def web_build(filename="index.html"):
    return send_from_directory(WEB_DIR, filename)


# --------------------------------------------------------------------------
# Routes - content API
# --------------------------------------------------------------------------

@app.route("/api/sections")
def api_sections():
    return jsonify({"sections": load_sections()})


@app.route("/api/sections/<section_id>/challenges")
def api_challenges(section_id):
    path = section_file(section_id, "challenges.json")
    if path is None:
        return jsonify({"error": "No challenges for that section."}), 404
    return jsonify(read_json(path))


@app.route("/api/sections/<section_id>/tracing")
def api_tracing(section_id):
    path = section_file(section_id, "tracing.json")
    if path is None:
        return jsonify({"error": "No tracing drills for that section."}), 404
    return jsonify(read_json(path))


@app.route("/api/sections/<section_id>/mcqs")
def api_mcqs(section_id):
    path = section_file(section_id, "mcqs.json")
    if path is None:
        return jsonify({"error": "No MCQs for that section."}), 404
    return jsonify(read_json(path))


# --------------------------------------------------------------------------
# Routes - the compiler
# --------------------------------------------------------------------------

@app.route("/api/health")
def api_health():
    return jsonify({
        "gcc_found": GCC is not None,
        "gcc_path": GCC,
        "gcc_version": gcc_version(),
        "flags": " ".join(CFLAGS),
        "run_timeout": RUN_TIMEOUT,
    })


@app.route("/api/run", methods=["POST"])
def api_run():
    """
    Body: { "code": "...", "section": "c-programming", "challenge_id": "c01" }
    or:   { "code": "...", "tests": [ {stdin, expected_stdout, name}, ... ] }

    Looking the tests up here, rather than trusting the browser, keeps the
    expected answers out of anything the page could accidentally reveal early.
    """
    data = request.get_json(silent=True) or {}
    code = data.get("code", "")
    tests = data.get("tests")

    if tests is None:
        section_id = data.get("section", "")
        challenge_id = data.get("challenge_id", "")
        path = section_file(section_id, "challenges.json")
        if path is None:
            return jsonify({"error": "Unknown section."}), 404
        challenges = read_json(path).get("challenges", [])
        match = next((c for c in challenges if c.get("id") == challenge_id), None)
        if match is None:
            return jsonify({"error": "Unknown challenge."}), 404
        tests = match.get("tests", [])

    return jsonify(compile_and_run(code, tests))


@app.route("/api/scratch", methods=["POST"])
def api_scratch():
    """Compile and run once with no marking - the 'just run it' button."""
    data = request.get_json(silent=True) or {}
    code = data.get("code", "")
    stdin_data = data.get("stdin", "")
    result = compile_and_run(code, [{
        "name": "Run",
        "stdin": stdin_data,
        "expected_stdout": "\x00__never_matches__",
    }])
    return jsonify(result)


# --------------------------------------------------------------------------

def main():
    print("")
    print("  Exam Prep")
    print("  ---------")
    if GCC:
        print("  gcc:  %s" % GCC)
        print("        %s" % gcc_version())
    else:
        print("  gcc:  NOT FOUND - the code checker will not work.")
        print("        See 'Installing gcc' in README.md.")
    port = 5000
    if "--port" in sys.argv:
        try:
            port = int(sys.argv[sys.argv.index("--port") + 1])
        except (IndexError, ValueError):
            print("  --port needs a number; using 5000")
    print("  open: http://127.0.0.1:%d" % port)
    print("")
    app.run(host="127.0.0.1", port=port, debug=False)


if __name__ == "__main__":
    main()
