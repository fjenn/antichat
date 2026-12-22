#!/bin/zsh
# The CV conversation, start to end, with screenshots.
T=${0:A:h}; S=$1; : > $S
python3 $T/uncrash.py; $T/ui.sh flow $T/flows/new.yaml; sleep 4
$T/ui.sh ask "Write a CV for Ana Lima, a junior accountant in Porto, as a Word document"; sleep 30
$T/ui.sh ask "Make it shorter and put it in a PDF"; sleep 35; $T/ui.sh shot 20
$T/ui.sh flow $T/flows/open2.yaml; sleep 3; $T/ui.sh shot 21; $T/ui.sh flow $T/flows/close.yaml
$T/ui.sh ask "In the Word file, change Porto to Lisbon and add a line about driving licence under skills"; sleep 35; $T/ui.sh shot 22
$T/ui.sh pair pair 20 21 22
