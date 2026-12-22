"""Writes robo.json: a first start and file work by hand, for robo.sh."""
import json, os

W = lambda s: {"eventType": "WAIT", "delayTime": s * 1000}
S = lambda n: {"eventType": "TAKE_SCREENSHOT", "screenshotName": n}
BACK = {"eventType": "ADB_SHELL_COMMAND", "command": "input keyevent 4", "delayTime": 2500}


def tap(d=2500, opt=False, **by):
    e = {"eventType": "VIEW_CLICKED", "elementDescriptors": [by], "delayTime": d}
    return {**e, "optional": True} if opt else e


def view(i, d=2500, opt=False):
    return tap(d, opt, resourceIdRegex="(.*/)?" + i)


def say(t):
    # Google's own typing fails on slow phones.
    return {"eventType": "ADB_SHELL_COMMAND", "delayTime": 2500,
            "command": "input text " + t.replace(" ", "%s")}


def ask(t, name, wait):
    return [view("composer-input", 1500), say(t), view("composer-(send|primary)", 4000),
            S(name + "-working"), W(wait), S(name)]


def attach(f):
    return [view("composer-add"), view("attach-files?", 4000),
            tap(2500, True, contentDescription="Show roots"),
            tap(3500, True, textRegex="Downloads"),
            # A grid of nine files leaves some below the screen (Galaxy S24):
            # search the folder for the file, then tap its name.
            tap(2500, True, contentDescription="Search"),
            {"eventType": "ADB_SHELL_COMMAND", "delayTime": 4000,
             "command": "input text " + f + " && input keyevent 66"},
            S("picker-" + f),
            tap(5000, True, resourceIdRegex="android:id/title", textRegex=f.replace(".", "\\.")),
            S("attached-" + f)]


NEW = [view("new-chat", 3000, True)]
# A phone with a stand-in model refuses most of this: no card to open, and
# Back would leave the app. ROBO_SMALL=1 also waits for the second download.
SMALL = bool(os.environ.get("ROBO_SMALL"))
# Back with no viewer open would leave the chat: close the preview, then
# bring the app to the front again (a system viewer).
CLOSE = view("file-preview-close", 2500, True)
FRONT = {"eventType": "ADB_SHELL_COMMAND", "delayTime": 3000,
         "command": "am start -n ai.antichat.app.dev/com.pocketpal.MainActivity"}
OPEN = lambda n: [] if SMALL else [view("made-file-open", 6000, True), S(n), CLOSE, FRONT]

# robo.sh pushes the model files to /data/local/tmp/antichat-models; the app
# takes them from there instead of downloading (`sideloaded` in
# adapters/model.ts). The lab network needed over 17 minutes for 2.6 GB.
SIDELOAD = {"eventType": "ADB_SHELL_COMMAND", "delayTime": 2000,
            "command": "chmod 755 /data/local/tmp/antichat-models && chmod 644 /data/local/tmp/antichat-models/*"}
steps = [W(6), S("welcome"), SIDELOAD, view("get-started", 4000), view("pick-download", 4000, True),
         view("extras-download", 5000, True), S("download")]
for n in range(4):
    steps += [W(75), view("wait-start", 5000, True)]
steps += [W(300 if SMALL else 1), S("ready")]
steps += attach("cv.docx") + ask("Make this shorter", "cv-shorter", 90) + OPEN("cv-opened")
if SMALL:
    steps += ask("Which job is this CV for?", "cv-question", 60)
steps += ask("Can I have this as a PDF?", "cv-pdf", 20)
steps += NEW + attach("expenses.csv") + ask("What did I spend in total?", "expenses", 70)
steps += NEW + attach("receipt.png") + ask("Put the items in an Excel file", "receipt", 100) + OPEN("receipt-opened")
steps += NEW + ask("Make a PowerPoint from these notes: launch is 4 March, budget 20k, Ana does the website", "slides", 70) + OPEN("slides-opened")
steps += NEW + attach("form.pdf") + ask("Fill this in: Ana Lima, born 3 May 1998, Porto", "form", 60)
here = os.path.dirname(os.path.abspath(__file__))
json.dump(steps, open(os.path.join(here, "robo.json"), "w"), indent=1)
print(len(steps), "steps in robo.json")

# Second run: web pages and every preview, light and dark.
NIGHT = lambda on: {"eventType": "ADB_SHELL_COMMAND", "delayTime": 4000,
                    "command": "cmd uimode night " + ("yes" if on else "no")}
SHOW = lambda f, n: [tap(5000, True, textRegex=f.replace(".", "\\.")), S(n), CLOSE, FRONT]
SHARE = lambda n: [view("file-preview-share", 4000, True), S(n), BACK, CLOSE, FRONT]
PREVIEWS = ["awide.xlsx", "areadme.md", "anote.txt", "pitch.pptx", "cv.docx", "expenses.csv"]
pages = steps[:steps.index(S("ready")) + 1]
pages += ask("Make a landing page for my yoga class in Lisbon, every Tuesday at 18:00", "page", 120)
pages += [view("made-file-open", 6000, True), S("page-opened"), CLOSE, FRONT]
pages += ask("Make the background dark blue and the text white", "page-edit", 100)
pages += [tap(6000, True, textRegex="Version 2.*"), S("page-v2"), *SHARE("page-share")]
pages += ask("Can I have this page as a PDF?", "page-pdf", 30) + [tap(6000, True, textRegex=".*\\.pdf"), S("page-pdf-opened"), CLOSE, FRONT]
pages += NEW + attach("bakery.html") + ask("When does the bakery open?", "bakery", 60) + SHOW("bakery.html", "bakery-shown")
QUESTIONS = {"awide.xlsx": "How many orders are there?", "areadme.md": "When do we leave?",
             "anote.txt": "What do I need to buy?", "pitch.pptx": "What is the plan?",
             "cv.docx": "Whose CV is this?", "expenses.csv": "What is the biggest expense?"}
for f in PREVIEWS:
    pages += NEW + attach(f) + ask(QUESTIONS[f], "ask-" + f, 45)
    pages += SHOW(f, "light-" + f) + [NIGHT(True)] + SHOW(f, "dark-" + f) + [NIGHT(False)]
pages += [NIGHT(False), S("end")]
json.dump(pages, open(os.path.join(here, "robo-pages.json"), "w"), indent=1)
print(len(pages), "steps in robo-pages.json")

# Third run: what the owner said to a real iPhone (build 20), word for word.
OPENED = lambda n: [view("made-file-open", 6000, True), S(n), CLOSE, FRONT, S(n + "-closed")]
owner = steps[:steps.index(S("ready")) + 1]
owner += ask("Mean Excel file that, uh, basically, uh, keeps track of my, of my sleep.", "o-sheet", 110) + OPENED("o-sheet-opened")
owner += ask("Create a PowerPoint about the slide you made about the Excel file you made.", "o-slides", 110) + OPENED("o-slides-opened")
owner += ask("Document where you put in the news of today.", "o-news", 150) + OPENED("o-news-opened")
owner += ask("Document. In a word document.", "o-word", 120) + OPENED("o-word-opened")
owner += NEW + ask("Of please looking something up on the web, like the news of today, and then putting that in a Word document.", "o-search", 170) + OPENED("o-search-opened")
owner += NEW + ask("Please create an HTML website.", "o-page", 130) + OPENED("o-page-opened")
owner += ask("More color", "o-color", 110) + OPENED("o-color-opened")
owner += [S("end")]
json.dump(owner, open(os.path.join(here, "robo-owner.json"), "w"), indent=1)
print(len(owner), "steps in robo-owner.json")
