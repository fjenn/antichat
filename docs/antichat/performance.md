# Performance

What was slow, how it was measured, and what each change gained. The
benchmarks are in `tools/antichat/bench` (see its README) and need no phone.
JavaScript times come from the app's own Hermes version on a desktop CPU; a
phone is several times slower, the ratios carry over. Nothing here was
measured on a phone yet.

## A streaming answer

Total JavaScript time for one answer, and what was written to the database.

| answer | before | after | MB written |
|---|---|---|---|
| short, 1k characters | 244 ms | 66 ms | 0.15 → 0.01 |
| typical, 3k | 1701 ms | 285 ms | 1.35 → 0.05 |
| long, 8k | 9958 ms | 1164 ms | 9.06 → 0.31 |
| thinking, 6k + 3k | 2618 ms | 805 ms | 11.67 → 0.39 |
| maths, Greek and HTML, 5k | 5065 ms | 590 ms | 3.77 → 0.13 |
| 8k at 60 tokens a second | 5930 ms | 716 ms | 5.03 → 0.15 |

Every step cleaned the whole answer again, so the cost grew with the square
of its length. Finished parts are now remembered, and the running answer is
stored once a second (and at once when it ends or the app is left).

## The wait before the next answer

Tokens the model reads before the first word of the 6th message.

| cache | before | after |
|---|---|---|
| plain (Qwen3) | 3364 | 67 |
| hybrid (Qwen3.5) | 3367 | 69 |
| sliding window (Gemma 4) | 3079 | 65 |

The follow-up suggestions, titles and memory pass that run after a reply
replace the chat in the model's only cache. `prompt/prime.ts` reads the chat
back afterwards. It stops as soon as the user sends; stopped halfway it is no
worse than before. The price is one more read of the chat after each reply,
in the background: more battery. It does not run while the app is in the
background. "Before" is a phone where follow-ups run; where nothing runs
after a reply, 380 to 730 tokens were read.

## Word lists

Hermes compiles a regex literal when the app is built, but `new RegExp` on
the phone, and `\p{L}` with `iu` takes about half a millisecond on a desktop.
Use `engine/wordMatch.ts` to look for words; never build a regex per word.

| | before | after |
|---|---|---|
| matching tools to a message (20 tools) | 151 ms | 0.5 ms |
| loading these modules | 106 ms | 11 ms |
| checking 6 citations of a web answer | 228 ms | 14 ms |
| finding sources for 6 sentences | 903 ms | 9 ms |

## Launch

The chat list waits for `ConversationStore.init`, which compared every
message of every chat. One statement now tells which chats changed
(`session_sync`), and only those are read. 300 chats of 30 messages, on
Node: 71 ms before, 0.5 ms plus 6 ms for the statement after. The first
launch after the update still reads everything once.

`ChatSessionStore.loadSessionList` read the settings of the chats one chat at
a time. They now come in one read: 2 queries for the list instead of one plus
one per chat (301 with 300 chats). On an Android 15 emulator with 300 chats,
median of five rounds: 74.5 ms for the old reads alone, 39 ms for the whole
list now.

## Drawing

Redraws of parts that had not changed:

| | before | after |
|---|---|---|
| composer, 50 dictation updates | 51 | 0 |
| 10 finished answers, 10 words of a file being written | 10 | 0 |

## Not done

- The tools offered to the model change order with the words of a message,
  which costs cache. Changing that can change answers.
- Thread count and flash attention on Android need a phone to measure.
