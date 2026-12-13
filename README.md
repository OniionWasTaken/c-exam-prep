# Exam Prep

A local study webapp. Two parts:

- **Coding challenges** - write C in the browser, press Submit, and a real `gcc`
  compiles it and runs it against the test cases. You get pass/fail per case,
  actual vs expected for the first failure, compiler errors and warnings, and a
  suggested solution explained line by line.
- **Exam mode** - timed multiple choice, one question at a time, a question
  navigator with mark-for-review, a score, and a review screen that shows the
  correct answer and says why each wrong option is wrong.

Currently set up for **C Programming (EE 251 / COE 281)**: 18 challenges and
90 MCQs. Other courses are a matter of adding a folder (see
[Adding a course](#adding-a-course)).

---

## Run it in three steps

1. Open the `examprep` folder in File Explorer.
2. Double-click **`start.bat`**.
3. Your browser opens at **http://127.0.0.1:5000**. Leave the black window open
   while you study; closing it stops the server.

If you prefer a terminal, step 2 is:

```powershell
powershell -ExecutionPolicy Bypass -File server.ps1
```

To use a different port:

```powershell
powershell -ExecutionPolicy Bypass -File server.ps1 -Port 5050
```

---

## What has to be installed

### gcc - required

The code checker is useless without it. **You already have it**: Code::Blocks
ships MinGW-w64, and the server finds it automatically at

```
C:\Program Files\CodeBlocks\MinGW\bin\gcc.exe   (gcc 14.2.0, MinGW-W64 UCRT)
```

It is **not on your PATH**, which is why typing `gcc` in a terminal says
"not recognized". That does not matter - the server looks in the usual
MinGW locations itself. The top right of every page shows `gcc ready` when it
has found one.

It also checks `C:\MinGW`, `C:\mingw64`, `C:\msys64\mingw64`, `C:\TDM-GCC-64`
and Dev-C++'s bundled MinGW. If yours is somewhere else:

```powershell
powershell -ExecutionPolicy Bypass -File server.ps1 -Gcc "D:\path\to\gcc.exe"
```

or set the environment variable `EXAMPREP_GCC`.

**Installing gcc** if you ever need it on another machine:

- *Windows, easiest*: install [Code::Blocks with MinGW bundled](https://www.codeblocks.org/downloads/binaries/) - take the
  installer whose name ends `-mingw-...-setup.exe`.
- *Windows, toolchain only*: [MSYS2](https://www.msys2.org/), then
  `pacman -S mingw-w64-ucrt-x86_64-gcc`. Add `C:\msys64\ucrt64\bin` to PATH.
- *WSL / Linux*: `sudo apt install build-essential`.

To put gcc on your PATH permanently (useful for compiling from a terminal
yourself, not needed by this app):

```powershell
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";C:\Program Files\CodeBlocks\MinGW\bin", "User")
```

Open a new terminal afterwards.

### Python - optional, and now installed

`server.ps1` needs nothing installed, and it is still the default: `start.bat`
runs it. Python is only needed for `app.py`, the Flask version of the same
backend.

Python **3.12.10** and **Flask 3.1.3** are now installed for your user account,
so `app.py` works too. It is not on PATH, so call it by its full path:

```powershell
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" app.py
```

Add `--port 5070` to run it beside `server.ps1` instead of fighting over port
5000. Avoid ports browsers refuse to open, 5060 among them - Chrome blocks that
one as a SIP port and will not load the page at all.

Both backends serve the same pages, the same API and the same compiler
settings, so it makes no difference which you use. To install Flask again on
another machine:

```powershell
python -m pip install -r requirements.txt
```

---

## Using it

### Coding challenges

Pick a challenge on the left. Read the statement and the sample, write your
code, press **Submit**.

- Your draft is saved per challenge in the browser, so closing the tab does not
  lose it. **Reset to starter** throws it away.
- **Tab** inserts four spaces inside the editor.
- After every attempt the suggested solution and its line-by-line explanation
  appear underneath the result, whether you passed or not.
- Compiler warnings are shown even when the program compiles. Read them: in an
  exam they are usually a real mistake.
- Comparison ignores trailing spaces on a line and Windows vs Unix line
  endings. Everything else must match exactly, blank lines included.
- A program that runs longer than 5 seconds is stopped and the case fails,
  which is what an endless loop looks like.

### Predict the output

Short fragments in the style of your three quiz papers. Read the code, type
exactly what it prints, press **Check**.

- Spacing in what you type is ignored; every other character must match.
- After each answer you get a step-by-step trace: what happens, the state of
  the variables, and the output so far after each step.
- Filter by difficulty or topic, and shuffle or keep the order.
- A drill you get wrong feeds the same weakest-topics panel as exam mode.
- No compiler is needed while you drill. Every expected answer was produced by
  running the fragment through gcc when the content was built.

Coverage, by topic: compound assignment (7), increment and decrement (6),
loops (6), pointers (5), strings and string.h (5), structs (4), precedence (3),
short-circuit evaluation (3), arrays and pointers (3), and one each of switch,
recursion, bitwise operators, integer division and data types. **47 in total.**

### Exam mode

Choose a difficulty, how many questions, which kinds, and how long. Then:

- Questions and the four options are **reshuffled on every attempt**, so you
  cannot remember "it was C last time".
- The navigator on the right shows which questions are answered (blue) and
  which you marked for review (yellow).
- Keys **1-4** pick an option, **left/right arrows** move between questions.
- Nothing is revealed until you submit. When the timer runs out the paper is
  submitted for you.
- The review screen lists every question with the correct answer, a short
  explanation, and a note on each option saying why it is right or wrong.

### Progress

Scores and weak topics are kept in the browser's `localStorage` on this
computer. The home page shows your last ten attempts, the topics you get wrong
most often, and how many challenges you have solved. **Clear all saved
progress** wipes it. Nothing is uploaded anywhere.

---

## Adding a course

Content lives in data files, never in code.

1. Make a folder: `sections/<your-course-id>/`
2. Put `challenges.json` and/or `mcqs.json` in it. Copy one from
   `sections/c-programming/` and edit.
3. Add an entry to `sections/sections.json` with `"active": true`.
4. Refresh the home page. There is nothing to rebuild.

### Challenge format

```json
{
  "id": "c01",
  "title": "Short title",
  "difficulty": "Easy",
  "topic": "Arrays",
  "statement": "What to do. A blank line starts a new paragraph.",
  "notes": "Optional hint shown under the statement.",
  "starter": "#include <stdio.h>\n\nint main(void)\n{\n    return 0;\n}\n",
  "samples": [{ "input": "3725", "output": "1 h 2 min 5 s" }],
  "tests": [
    { "name": "Shown next to PASS/FAIL",
      "stdin": "3725\n",
      "expected_stdout": "1 h 2 min 5 s\n" }
  ],
  "solution": "...complete C program...",
  "explanation": [
    { "line": "5", "code": "int hours = t / 3600;", "text": "Why this line exists." },
    { "line": "7-9", "code": "the loop", "text": "Groups of lines are fine." }
  ],
  "takeaway": "Optional one-line summary."
}
```

Tests are looked up **on the server** from the challenge id, so the expected
output is never sent to the browser before you submit.

### MCQ format

```json
{
  "id": "m01",
  "type": "output",
  "difficulty": "Easy",
  "topic": "Integer division",
  "verify": true,
  "question": "What does this program print?",
  "code": "...complete C program, optional...",
  "options": ["3 3.5", "3.5 3.5", "3 3.0", "4 3.5"],
  "answer": 0,
  "option_notes": ["why A is right", "why B is wrong", "...", "..."],
  "explanation": "The idea being tested."
}
```

- `type` is `"output"` (predict what it prints) or `"knowledge"` (library and
  theory). The exam settings can filter on it.
- `answer` is an index into `options` **as written here**. The shuffling is
  handled for you, and `option_notes` follows the options through the shuffle.
- `"verify": true` means the checker will compile `code`, run it, and insist
  that `options[answer]` is exactly what it prints. Use it for every
  output question with a deterministic result. Leave it `false` for knowledge
  questions, undefined behaviour, and anything that would loop forever.

### Predict-the-output format

`sections/<course>/tracing.json`:

```json
{
  "section": "c-programming",
  "title": "Predict the output",
  "intro": "shown under the heading",
  "tracing": [
    {
      "id": "t01",
      "difficulty": "Easy",
      "topic": "Compound assignment",
      "preamble": "All variables are int.",
      "snippet": "the fragment the student reads",
      "code": "a complete program, used ONLY to verify the answer",
      "expected": "exactly what it prints",
      "caution": "optional - shown in yellow, e.g. undefined behaviour",
      "trace": [
        { "step": "what happens", "vars": "the state after it", "out": "output so far" }
      ],
      "explanation": "the rule in one or two sentences"
    }
  ]
}
```

`snippet` is what the student sees, `code` is what the verifier compiles. The
last row of `trace` must end on the complete `expected` string - the checker
enforces this, so a walkthrough can never contradict the answer being marked.

### Checking your content

```powershell
powershell -ExecutionPolicy Bypass -File tools\verify.ps1
```

This compiles every suggested solution and runs it against every test case,
compiles every `"verify": true` MCQ and checks its stated answer, confirms each
starter file at least parses, and looks for duplicate ids, wrong option counts,
mismatched `option_notes` and identical options. Run it after every edit.

---

## How the content was checked

Not by eye. `tools/verify.ps1` was run against the real compiler:

- All **18 challenges**: the suggested solution compiled with
  `gcc -Wall -Wextra -std=c11` and run against all **49 test cases**. Every
  expected output in `challenges.json` is a byte-for-byte match with what the
  program actually printed, after normalising trailing whitespace and line
  endings. No solution produces a compiler warning.
- All **18 starter files**: compiled with `-fsyntax-only` so none of them opens
  the page already broken.
- **58 of the 90 MCQs** (every output question with a deterministic result):
  the snippet compiled, run, and its output compared against the option named
  by `answer`.
- All **47 predict-the-output drills**: the full program compiled and run, and
  its output compared against `expected` character for character. The checker
  also requires the last row of each trace to end on that same string.
- **154 program runs compared in total, all matching.**
- The remaining 32 MCQs (knowledge questions, undefined behaviour, the
  deliberate infinite loop) cannot be settled by running them and were written from the
  C standard's rules and checked against
  [w3schools.com/c](https://www.w3schools.com/c/) and cppreference. Each is
  labelled in the question text where undefined behaviour applies.

The drills turned up a second finding. `j = (i = 6) + (j = 3);` - taken
straight from your expressions quiz, whose key says `6 9` - is **undefined
behaviour**: `j` is written twice with no sequence point between the writes.
MinGW does print `6 9`, and gcc warns `operation on 'j' may be undefined`. The
drill keeps the answer your course expects and says plainly that no compiler is
obliged to produce it.

One question was corrected by this process: a `printf("%.0f", 2.5)` item
assumed round-half-to-even, but MinGW's C library rounds half away from zero
and printed `3`. The halfway case was removed rather than tied to one
platform's library.

The app itself was driven end to end in a browser: a passing submission, a
failing one (checking the actual vs expected panel), a program that does not
compile, an infinite loop (stopped at 5 seconds), and a full 10-question exam
with marking, the navigator, scoring, and the review screen with shuffled
options.

---

## Assumptions

Decisions made without stopping to ask, as instructed.

1. **The backend is PowerShell, not Flask.** The brief said Flask or Express.
   When this was built the machine had neither Python nor Node, `winget`'s
   package index was failing, and repairing it needs administrator rights -
   none of which was a good use of the night before an exam. `server.ps1` needs
   nothing installed and does exactly the same job.

   *Since then:* the winget index recovered, so Python 3.12.10 and Flask 3.1.3
   were installed and `app.py` was tested end to end - pages, content API,
   `/web/` preview, a passing submission, a compile error with its gcc message,
   and the 5-second timeout. Both backends now work and serve identical
   responses. `server.ps1` stays the default because `start.bat` needs no
   arguments and no interpreter.
2. **Content style follows your Lab 6 and Lab 7 files**: embedded and
   electrical examples (resistor networks, ADC counts, GPIO registers, cell
   voltages, sensor structs), `main()` often supplied with the work in the
   functions, and "expected output" stated in the problem. Two challenges
   (c14, c15) are deliberately close to Lab 7 Tasks 2 and 3.
3. **MCQ style follows your three quiz PDFs**: predict-the-output snippets on
   operator precedence, short-circuit evaluation, compound assignment and
   pre/post increment, since that is clearly how this course examines C.
4. **Difficulty split**: 18 Easy, 45 Medium, 27 Hard across the 90 MCQs, and
   6 Easy / 8 Medium / 4 Hard across the challenges. Medium is the largest
   group because that is where the exam questions sit.
5. **Timer defaults to 90 seconds per question** (so 20 questions is 30
   minutes). Fixed lengths and "no limit" are also offered.
6. **Output comparison ignores trailing whitespace and line-ending style**, as
   specified, and also ignores trailing blank lines at the very end. Blank
   lines in the middle of the output are significant.
7. **`sizeof` answers assume a 64-bit build** (`int` 4, `short` 2, `double` 8,
   pointer 8), which is what your MinGW produces. One question says so in its
   wording.
8. **Progress is per browser, in `localStorage`**, not a file on disk. It is
   the simplest thing that survives a refresh, and the brief allowed either.
9. **The editor is a plain textarea**, not a syntax-highlighting component. No
   internet connection is needed and nothing has to be installed; Tab indents
   by four spaces.
10. **Three placeholder sections** (Digital Systems, Circuit Theory) are listed
    as inactive to show where another course goes.
11. **Each challenge's test cases live on the server** and are fetched by id at
    submit time, so the expected answers are not sitting in the page.
12. The server binds to **127.0.0.1 only**. It compiles and runs arbitrary C by
    design, so it must not be exposed to a network. Do not change the bind
    address.
13. **`gcc -lm` is always passed**, so `math.h` functions link without you
    having to think about it.
14. **Challenge c17 writes `readings.txt`** into a temporary directory that is
    deleted after the run, so it leaves nothing behind.
15. **The predict-the-output drills ask you to type the answer**, not to pick
    from four options. Your quiz papers give no options either, and typing it
    forces you to commit to the exact characters. Spacing is forgiven because
    the spacing of `printf("%d %d", ...)` is not what is being tested.
16. **Drills are marked one at a time, not as a timed paper.** Exam mode
    already provides the timed paper; these are for practice, so feedback is
    immediate.
17. **"Host the website" was taken to mean publishing it as a Claude artifact
    page**, the one hosting this machine can reach without an account,
    a deploy key or a domain. The hosted copy cannot compile C - no web page
    can - so it carries the drills, exam mode and the challenge solutions, and
    replaces the runner with a paste-your-output self-check. The local app
    stays the place where code actually gets compiled.
18. **The hosted copy duplicates the three content JSON files under `web/`**
    rather than reading them from `sections/`. A published page can only load
    its own files, and a copy is simpler than a build step; the README says to
    re-copy after editing content.

---

## Files

```
examprep/
  start.bat                      double-click to run
  server.ps1                     backend, no install needed (default)
  app.py                         same backend in Flask, for when Python exists
  requirements.txt               Flask
  README.md                      this file
  pages/
    index.html                   home: sections and progress
    challenges.html              challenge list and editor
    tracing.html                 predict-the-output drills
    exam.html                    settings, exam, results, review
  static/
    css/style.css
    js/common.js                 fetch helpers, escaping, progress store, shuffle
    js/home.js
    js/challenges.js
    js/tracing.js
    js/exam.js
  sections/
    sections.json                the list of courses
    c-programming/
      challenges.json            18 challenges
      mcqs.json                  90 MCQs
      tracing.json               47 predict-the-output drills
  web-build.zip                  the hosted build, zipped for drag-and-drop hosts
  web/                           the hosted build (see below)
    index.html                   all four views in one page
    app.css
    app.js
    data/*.json                  copies of the three content files
  tools/
    verify.ps1                   compiles and checks all of the above
```

## The hosted copy

`web/` is a standalone build of the same app for publishing as a web page. It
has the drills, exam mode and the challenges - and the challenges **do compile
and run**.

A web page cannot run a compiler itself, so the hosted build sends your code to
[Compiler Explorer](https://godbolt.org) and asks it to build and run the
program. That service uses **gcc 14.2.0**, the same version as the Code::Blocks
compiler on this laptop, with the same `-Wall -Wextra -std=c11` flags, plus
`-lm`. Each test case is a separate request: the program is built, given that
case's input, and its output compared the same way the local app compares it.

Worth knowing:

- **Your code leaves the page.** It goes to godbolt.org to be compiled. Nothing
  else does - scores and drafts stay in your browser. The local app sends
  nothing anywhere.
- Compiler Explorer kills a program after **20 seconds**. The local limit is 5.
  If one test case hangs, the run stops there rather than waiting out the kill
  on every remaining case.
- Each test case costs a network round trip, so a four-case challenge takes a
  few seconds rather than being instant.
- There is a difference worth remembering for the exam: Compiler Explorer runs
  gcc on **Linux with glibc**, while your laptop runs **MinGW** against the
  Windows C runtime. The compiler is the same, the C library is not. It shows
  up in corners like `printf("%.0f", 2.5)`, which rounds differently between
  the two. For everything in these challenges the two agree.
- Offline, each challenge still lets you paste what your program printed and
  checks it against the expected output.

Everything else is identical, and the content files under `web/data/` are
copies of the verified ones. After editing any content, refresh them:

```powershell
copy sections\c-programming\*.json web\data\
```

To see the hosted build locally before publishing it, start the server and open
`http://127.0.0.1:5000/web/`.

### Getting to it from another device

The build is published as a Claude artifact:

> https://claude.ai/artifact/Gy16YRaDZi8c2Lc3Q2XrEZ

A new artifact is **private to you**, so on a phone or another laptop it will
ask you to sign in to the same Claude account. To open it anywhere without
signing in, share it: open that link on this machine, use the page's **Share**
menu, and choose the option for anyone with the link. Only the owner can do
this - it cannot be done from the app.

If you would rather host it outside Claude, `web-build.zip` is the whole site,
68 KB, with `index.html` at the top. It is plain static files, so any static
host serves it:

- **Netlify Drop** (<https://app.netlify.com/drop>) takes the zip with no
  account and gives you a public URL straight away.
- **GitHub Pages**: already live. See the section below.
- Any web space you already have: copy `web/` into it.

### GitHub Pages - live

| | |
|---|---|
| **Site** | <https://oniionwastaken.github.io/c-exam-prep/> |
| **Repository** | <https://github.com/OniionWasTaken/c-exam-prep> |

Open the site from any device. No account, no sign-in.

`.github/workflows/pages.yml` publishes **`web/`** - and only `web/` - on every
push to `main`. To change the site, edit the files and:

```powershell
git add -A
git commit -m "what changed"
git push
```

The deploy takes about twenty seconds. Watch it with `gh run watch`, or on the
repository's **Actions** tab.

After editing any content, refresh the published copies first, or the live site
keeps serving the old questions:

```powershell
copy sections\c-programming\*.json web\data\
powershell -ExecutionPolicy Bypass -File tools\verify.ps1
git add -A
git commit -m "new questions"
git push
```

Commits are attributed to `OniionWasTaken@users.noreply.github.com`, GitHub's
private address for your account, so your university address stays out of the
public commit log.

#### The repository has to stay public

This was tried and measured, not assumed. Setting the repository to private
**unpublishes the Pages site**: the Pages API immediately returns 404 and the
URL starts serving nothing. The site appears to survive for about ten minutes
only because the CDN keeps serving a cached copy - a request with a cache
buster returns 404 straight away. GitHub Pages serves private repositories only
on Pro, Team and Enterprise; this account is on Free.

So the choice is:

- **public repository, working site** - what is set up now, or
- **private repository, no site** - use the Claude artifact copy instead, which
  is private to your account and opens on any device you sign in on, or
- **GitHub Pro**, which allows both.

One thing worth being clear about: the published site serves `data/mcqs.json`,
`data/tracing.json` and `data/challenges.json` to anyone with the link. Making
the repository private would hide the source listing but not the question bank,
because the site itself hands it out. Hiding the content means taking the site
down, not just delisting the repository.

Only `web/` is served as a web page. The rest of the repository is readable as
source but never served, which is the point of the next paragraph.

Do not put the `sections/`, `server.ps1` or `app.py` files on a public host.
They are the local app, and the server is meant for 127.0.0.1 only - it
compiles and runs whatever C it is sent.

## Troubleshooting

**"gcc NOT found" in the top right.** The server could not find a compiler in
any of the usual places. Pass `-Gcc "full\path\to\gcc.exe"`.

**`start.bat` flashes and closes.** Run it from a terminal instead to see the
error: `powershell -ExecutionPolicy Bypass -File server.ps1`.

**"Could not listen on port 5000."** Something else has the port. Use
`-Port 5050` and open http://127.0.0.1:5050.

**The page says "backend not reachable".** The server window was closed.
Start it again.

**A challenge fails but your output looks identical.** Check for a missing or
extra newline, and check the spacing inside the line - the comparison forgives
trailing spaces at the end of a line but nothing else.
