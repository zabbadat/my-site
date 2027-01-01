# Automated hero video edit

Raw hive-rescue and honey-harvest footage can be turned into a hero-ready MP4 without CapCut or Premiere.

## Local pipeline (available now)

`tools/hero-web-edit.sh` uses ffmpeg. It trims, fits the picture to 1920×1080, encodes H.264, drops audio for muted hero autoplay, and writes a fast-start MP4.

```bash
tools/hero-web-edit.sh raw/hive-rescue.mov promo/hive-rescue.mp4 00:00:08 40
```

The homepage hero currently plays `/promo/zabbadat-hero-promo.mp4`. A new file in `promo/` can replace that source after review. The hero screen is 16:9 and uses `object-fit: contain`.

This pipeline does not choose the best moments. Pass a start time and duration, or feed it a clip that is already the right length.

## Hosted editing APIs (need an account key)

These can take raw footage and render a finished MP4 from a template. None is connected yet. No API key is stored for this site.

| Service | What it automates | Fit for this site |
| --- | --- | --- |
| Shotstack | JSON timeline, trim, text, captions, hosted MP4 | Best hosted editor for a repeatable hero template |
| Creatomate | Visual templates plus an API | Good if the same title card should sit on every harvest clip |
| JSON2Video | Scene JSON, optional voiceover and subtitles | Useful if clips need captions |
| Cloudinary | Upload, trim, transcode, delivery URL | Strong for hosting and format conversion, weaker as a timeline editor |
| FFmpeg, this repo | Trim, scale, compress, web MP4 | Already set up; no outside account |

A hosted API would plug in after upload: raw file in, edited MP4 out, then the finished file is what the hero plays. The site does not yet have a public raw-footage upload for these ad clips.

## What the hero needs

The current hero clip is H.264, 1920×1080, 30 fps, about 55 seconds, and silent. Keep new hero files in that shape so muted autoplay works on phones.
