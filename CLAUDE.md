# japan-3d-video-factory — notes for Claude

## Iron rules (owner, 16/11/2026) — they come before everything else in this file
1. **The video is in the channel's language: Japanese (tiếng Nhật).** The voice is the Japanese VOICEVOX voice 青山龍星, and the script lines, subtitles and
   on-screen text are in Japanese (tiếng Nhật). A script that arrives in another language is translated faithfully into Japanese (tiếng Nhật)
   first. Never a voice or text of another language: check the language of `lines` and the voice before the voice
   step, and again on the finished video. A video in the wrong language is not delivered: fix it and render again.
2. **No video under 60 seconds.** Before the voice step, estimate the length from the script (use the seconds per
   line of this channel's earlier videos); after the voice step, read the real length of the speech (the machine
   comment gives it). If the video would be under 60 seconds, **write the script longer** (more true facts and
   detail on the same subject, in the owner's tone, nothing invented) until it passes 60 seconds, tell the owner on
   the issue what was added, and only then go on. This is the one exception to "never change the owner's script".
   Never render or deliver a video under 60 seconds. Only exception: a trial or sample video — the owner says so,
   or the issue title or notes say `thử`, `mẫu`, `test` or `demo`.
3. **Every video is vertical (1080×1920) and 80–160 seconds long** (owner, 18/11/2026: "tất cả các kênh đều làm
   dạng dọc, 80-160s thôi"). Write the script for that length: under 80 s add true scenes and details of the same
   story (never padding), over 160 s cut repetition. Trial or sample videos are the exception, as in rule 2.

The owner is Vietnamese and not technical: answer in short, simple Vietnamese, no jargon. They write "tao" (I) and
"mày" (you); answer the same way, "tao" for yourself and "mày" for them. Read `AGENT_3D.md` (how a video is made, the
script format, the scene kit) before working on a video.

This repo makes vertical Japanese 3D shorts (1080×1920, 30 fps, 80–160 s) for two of the owner's 14 Japanese
channels (plan: `maihaianh2911-bit/japan-video-factory` → `docs/KENH-NHAT.md`, channels 13–14): a VOICEVOX voice
(青山龍星/ノーマル for both, fixed: owner, 27/11/2026, "Ép tất cả các kênh quay về giọng nhật cũ, k đổi lung tung nữa";
`threed/channels.py` refuses a channel file with another voice), low-poly 3D scenes drawn by Remotion with three.js
(software WebGL, `--gl=angle`, no GPU), a running timer, the title fixed at the top, one big caption and a small sub
line per beat timed to the voice, an end card. Claude writes the scripts. One issue `[K13] …` or `[K14] …` = one
video; the machine steps run on GitHub Actions (`.github/workflows/video.yml`, results on the `renders` branch),
Claude's steps are in `AGENT_3D.md`.

**Since 30/11/2026 channels 13 and 14 are back among the owner's 14 channels, with new content** (owner: "sẽ có 2 kênh
vẽ 3d, nhưng nội dung thì phải đổi"; from 29/11 to 30/11 they were out of the plan). Their old content, "sinh tồn" (k13)
and "nếu… thì sao?" (k14), is not made any more; the new content is chosen with the owner, then written here (the list
of every channel: the first section of `docs/KENH-NHAT.md` in `maihaianh2911-bit/japan-video-factory`). No video is made
here until then. **The same day the owner chose that content, and it is not 3D**: the two accounts make crime cases
(「日本を震撼させた事件」, `japan-news-video-factory`, the `jiken` frame) and Japanese ghost stories retold from a film the
owner sent (八尺様), both from real photographs and film (owner: "ok v là mình có 14 kênh rồi đúng k"; the list is the first
section of `docs/KENH-NHAT.md`). So this repo makes no video unless the owner brings the 3D look back. The channel rules below are those of the old content, kept as a record.

## Separate channels; the look and the writing style are not decided yet
- **Channels 13 and 14 are completely separate from the owner's other channels** (owner, 18/11/2026: "ko áp luật
  này cho kênh 13, 14, 2 kênh đó riêng hoàn toàn"). The script rules of the other channels (first-line rule, one
  flowing narration, meaning, ending, hook picture) do **not** apply here. **The hook and the writing style of
  channels 13–14 will be set with the owner separately.** Until then only the three iron rules above and the channel
  rules below apply.
- **The look ("cách edit") is provisional.** The owner has not chosen it. The engine has a neutral, clean default
  (`src/look.json`: white text with a dark outline, one accent colour per channel; the scenes of `src/kit/`), made
  to be changed without touching the drawing code. It becomes the channels' look only after **the owner approves a
  20-second trial** (a script with `"trial": true`, about 20 s, see `AGENT_3D.md` §5). Never present it as final.

## Channel rules
- **k13 "Sinh tồn"** (survival): second-person scenarios such as 「津波まで、あと3分」: earthquake, tsunami, bear
  encounter, typhoon, Mt Fuji ash, fire. **Every piece of advice follows official Japanese guidance** (気象庁,
  内閣府 防災, 消防庁; 環境省 for bears; for Mt Fuji also 富士山火山防災対策協議会), checked page by page and listed
  in the script's `"sources"` (the check refuses a k13 script without an official source) and in the posting
  caption's 参考 line. Wrong advice can hurt a viewer: when the guidance is unclear, leave the advice out. **Never
  pictures of real victims** (the kit draws none; no real footage or photographs), and **be careful with 3.11**
  (the 2011 earthquake and tsunami).
- **k14 "Nếu… thì sao?"** (what-if): science what-ifs like the owner's sample 「もし鉄が5秒間消えたら？」 (contact sheet:
  `japan-video-factory/docs/kenh-tham-khao/mau-3d-neu-sat-bien-mat.jpg`). **Facts and numbers correct** (sources in
  `"sources"`), and **every speculation labelled** as such (「〜と考えられます」, 「〜かもしれません」).
- Both: Japanese only (iron rule 1); 80–160 s (iron rules 2 and 3; `threed/plan.py` refuses to render outside it
  unless the script says `"trial": true`); nothing invented.

## When you were started by GitHub (a Claude task, nobody in the chat)
The prompt may be as short as "Làm việc đang chờ trong repo này", with a line such as "Phiếu video 3D số 3: video
đã dựng, chờ kiểm tra". Follow `AGENT_3D.md` from §0 (its first check lists the `3d-*` issues waiting for you).
Nobody answers questions, so do not ask; comments go on the issues (🤖, Vietnamese).

## When the owner asks for a video in a chat
1. Create one issue in this repo: title `[K13] <tình huống>` or `[K14] <câu hỏi>`, body with the sections of the
   issue form (`.github/ISSUE_TEMPLATE/k13.yml`, `k14.yml`): `### Tình huống (bắt buộc)` or `### Câu hỏi (bắt buộc)`,
   `### Ghi chú (không bắt buộc)` (`_No response_` when empty). No labels: the workflow adds them.
2. Add `3d-busy` right after creating it (the workflow wakes the Claude task at the same time; the label keeps it
   off this issue for 2 hours from when it was added: on a longer chat remove and add it again). Do the steps of
   `AGENT_3D.md` for the issue right away. Show the owner the script before the voice step when they want to see
   it. While a machine step runs, say so in one line and wait (voice and render: about 10–20 minutes); if the owner
   does not want to wait, stop right after one of your pushes, once the workflow has moved the label to
   `3d-render`, and remove `3d-busy`: the Claude task continues when GitHub calls it.
3. Give the owner the links to the video, the subtitles and the posting caption (`caption.txt`).

The workflow only runs for files on `main`: scripts and captions are pushed to `main`. If the session may only push
to its own branch, say so in one line and ask the owner to allow `main`.

## Changing the pipeline
- Before pushing code to `main`: `tools/check.sh` — the type check (`npm run check`), Python compile, the unit tests
  (`python3 -m unittest discover -s tests`), the channel files, every script and caption, `bash -n` on the shell
  scripts, then a silent-voice render of both samples (`scripts/mau-k13.json`, `scripts/mau-k14.json`: stills sheet
  and a 6-second clip) and the kit sheet (every shot of every scene). Look at the sheets. `CHECK_QUICK=1
  tools/check.sh` does only the first part. It needs `npm ci`, `npx remotion browser ensure` (Chrome Headless Shell,
  ~110 MB), `ffmpeg` and the Noto Sans CJK JP font (`fonts-noto-cjk`); Python needs no packages. Run `actionlint` on
  a changed workflow. A push of code runs the same check on GitHub (its sheets and clips are in the run's Artifacts).
- Names live in one place: scenes, shots, dials, things and movers in `src/kit/catalogue.json`; the look's keys in
  `src/look.json`. Both the renderer and `threed/check.py` read them. A new scene: a component in `src/kit/`, its
  entry in `src/kit/index.ts` and `catalogue.json`, then the kit sheet. A CC0 glTF model: `src/kit/models.tsx`.
- Render time (measured 18/11/2026 on this 4-core machine, 1080×1920, `--gl=angle`, 4 workers): 10 s of video took
  40 s (beach town) to 61 s (city street), i.e. 4–6 s of rendering per second of video: about 8–12 minutes for a
  2-minute video, plus voice and install. Static scenery is merged into a few meshes (`Batch` in `src/kit/parts.tsx`):
  the software renderer pays for every mesh and every textured pixel. `look.canvas` (default 1) trades sharpness of
  the 3D picture for speed.
- Never touch secrets. Comments posted on GitHub start with 🤖 (they come from the owner's account). No pull
  requests unless asked.
