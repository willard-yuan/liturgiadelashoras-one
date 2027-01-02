#!/usr/bin/env python3
"""
Batch-generate Spanish neural audio (MP3) + paragraph-level timestamp JSON +
monthly manifest.json for Liturgia de las Horas using mlx-audio (Kokoro-82M).

Outputs to .audio-out/audio/<YYYY>/<mes>/<DD>/<hour>/<voice>.{mp3,json}
and .audio-out/audio/<YYYY>/<mes>/manifest.json, ready for Cloudflare R2 upload.

Usage:
  python scripts/generate-audio.py --month=2027/ene
  python scripts/generate-audio.py --month=2027/ene --days=01,02 --hours=laudes,visperas,completas
  python scripts/generate-audio.py --month=2027/ene --voices=em_alex,ef_dora --force
"""

import argparse
import html as html_lib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

# Point phonemizer to bundled espeakng-loader before importing misaki/kokoro
import espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper

EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())

from mlx_audio.tts.utils import load_model

ROOT = Path(__file__).resolve().parent.parent
DIST_SYNC = ROOT / "dist" / "sync"
DEFAULT_OUT = ROOT / ".audio-out"
MODEL_ID = "mlx-community/Kokoro-82M-bf16"
ALL_HOURS = ["oficio", "laudes", "tercia", "sexta", "nona", "visperas", "completas"]
DEFAULT_HOURS = ["laudes", "visperas", "completas"]
DEFAULT_VOICES = ["em_alex", "ef_dora"]

ACCENT_FIXES = [
    (re.compile(r"\boracion\b", re.I), "Oración"),
    (re.compile(r"\bantifona\b", re.I), "Antífona"),
    (re.compile(r"\bsantisima\b", re.I), "Santísima"),
    (re.compile(r"\bcantico\b", re.I), "Cántico"),
    (re.compile(r"\bconclusion\b", re.I), "Conclusión"),
    (re.compile(r"\bbendicion\b", re.I), "Bendición"),
    (re.compile(r"\binvocacion\b", re.I), "Invocación"),
]

RUBRIC_CUE_RE = re.compile(
    r"^(?:[VR]\.|Ant(?:\s*\d+)?\.?|V/|R/|[–—\-†*]|\([^)]*\)|O bien:?)$", re.I
)
SPOKEN_RUBRIC_RE = re.compile(
    r"^(?:INVOCACI[OÓ]N INICIAL|BENDICI[OÓ]N|Padre nuestro\.{0,3}|C[áa]ntico de (?:Zacar[íi]as|Mar[íi]a|Sime[óo]n)\b)",
    re.I,
)
BIBLE_REF_RE = re.compile(
    r"\s*(?:[-–—]\s*)?\b(?:Gn|Ex|Lv|Nm|Dt|Jos|Jue|Rt|Sm|Re|Cro|Esd|Neh|Tob|Jdt|Est|Mac|Job|Sal|Prov|Ecl|Cant|Sab|Eclo|Is|Jr|Lam|Bar|Ez|Dn|Os|Jl|Am|Abd|Jon|Mi|Miq|Nah|Hab|Sof|Ag|Zac|Mal|Mt|Mc|Lc|Jn|Hch|Rm|Rom|Co|Cor|Ga|Gal|Ef|Flp|Col|Ts|Tes|Tm|Tim|Tit|Flm|Hb|Heb|St|Sant|Pe|Ped|Jds|Ap)\s+\d[\d,.\s\-a-z]*$",
    re.I,
)


def normalize_caps(text: str) -> str:
    def lower_word(m: re.Match) -> str:
        w = m.group(0)
        return w if re.fullmatch(r"[IVXLCDM]+", w) else w.lower()

    out = re.sub(r"[A-ZÁÉÍÓÚÜÑ]{4,}", lower_word, text)
    for regex, replacement in ACCENT_FIXES:
        out = regex.sub(
            lambda m: replacement if m.group(0)[0].isupper() else replacement.lower(),
            out,
        )
    return out[0].upper() + out[1:] if out else out


def strip_bible_ref(text: str) -> str:
    text = re.sub(r"^(LECTURA BREVE)\s+[A-ZÁÉÍÓÚ][a-z]+\s+\d.*$", r"\1", text, flags=re.I)
    text = BIBLE_REF_RE.sub("", text)
    text = re.sub(r"\s*-\s*\d+\s*$", "", text)
    return text.strip()


def strip_tags(fragment: str) -> str:
    return html_lib.unescape(re.sub(r"<[^>]+>", "", fragment))


def extract_readable_text(tag: str, inner_html: str) -> str:
    is_heading = tag in ("h2", "h3")
    if is_heading:
        text = re.sub(r"\s+", " ", strip_tags(inner_html)).strip()
        if not text:
            return ""
        text = re.sub(r"[†*]", "", strip_bible_ref(text))
        text = re.sub(r"\s+", " ", text).strip()
        return normalize_caps(text)

    # Check if paragraph is pure .rubric
    without_rubric = re.sub(r'<span\s+class="rubric"[^>]*>[\s\S]*?</span>', "", inner_html, flags=re.I)
    if not re.sub(r"\s+", "", strip_tags(without_rubric)):
        raw = re.sub(r"\s+", " ", strip_tags(inner_html)).strip()
        if not SPOKEN_RUBRIC_RE.match(raw):
            return ""
        spoken = re.sub(r"[†*]", "", strip_bible_ref(raw))
        spoken = re.sub(r"\s+", " ", spoken).strip()
        m = re.match(r"^(C[áa]ntico de (?:Zacar[íi]as|Mar[íi]a|Sime[óo]n))", spoken, re.I)
        if m:
            spoken = m.group(1)
        return normalize_caps(spoken)

    # Remove inline rubric cue spans
    def clean_rubric(m: re.Match) -> str:
        r_text = re.sub(r"\s+", " ", strip_tags(m.group(0))).strip()
        if not r_text or RUBRIC_CUE_RE.match(r_text) or r_text.startswith("(") or r_text.endswith(")"):
            return ""
        return m.group(0)

    cleaned = re.sub(r'<span\s+class="rubric"[^>]*>[\s\S]*?</span>', clean_rubric, inner_html, flags=re.I)

    # Preserve pauses across <br> where preceding text lacks punctuation
    parts = re.split(r"<br\s*/?>", cleaned, flags=re.I)
    joined_parts = []
    for part in parts:
        plain = re.sub(r"\s+", " ", strip_tags(part)).strip()
        if not plain:
            continue
        if joined_parts and not re.search(r'[,.;:?!»"”–—-]$', joined_parts[-1]):
            joined_parts[-1] += "."
        joined_parts.append(plain)

    text = " ".join(joined_parts)
    text = re.sub(r"[†*]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or re.fullmatch(r"\([^)]*\)", text):
        return ""
    text = re.sub(r"^(?:[VR]\.|Ant(?:\s*\d+)?\.)\s*", "", text, flags=re.I).strip()
    if not text:
        return ""
    text = re.sub(r"^OREMOS[,.:]?\s*", "Oremos. ", text, flags=re.I)
    return text


def extract_prayer_segments(html_path: Path):
    """Return list of dicts: {i: dom_child_index, is_heading, section, text}."""
    raw = html_path.read_text(encoding="utf-8")
    m = re.search(r'<article\s+id="cuerpo"[^>]*>([\s\S]*?)</article>', raw, re.I)
    if not m:
        return []
    article = m.group(1)
    # Match direct child blocks in exact DOM order so `i` matches #cuerpo.children[i]
    blocks = re.findall(r"<(h2|h3|p)\b[^>]*>([\s\S]*?)</\1>", article, re.I)
    segments = []
    current_section = "Oración"
    for dom_idx, (tag_raw, inner) in enumerate(blocks):
        tag = tag_raw.lower()
        text = extract_readable_text(tag, inner)
        if not text:
            continue
        is_heading = tag in ("h2", "h3")
        if is_heading:
            current_section = text if len(text) <= 36 else text[:35] + "…"
        segments.append({
            "i": dom_idx,
            "is_heading": is_heading,
            "section": current_section,
            "text": text,
        })
    return segments


def encode_mp3(wav_path: Path, mp3_path: Path, bitrate: str):
    ffmpeg = "/usr/local/bin/ffmpeg" if Path("/usr/local/bin/ffmpeg").exists() else "ffmpeg"
    subprocess.run(
        [ffmpeg, "-y", "-i", str(wav_path), "-ac", "1", "-b:a", bitrate, str(mp3_path)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def split_for_kokoro(text: str, max_len: int = 240) -> str:
    """Split long paragraphs with '\\n' so Kokoro's Spanish EspeakG2P never truncates."""
    if len(text) <= max_len:
        return text
    parts = re.findall(r"[^.?!;:]+[.?!;:]*\s*", text) or [text]
    lines = []
    buf = ""
    for raw in parts:
        part = raw.strip()
        if not part:
            continue
        if buf and len(buf) + 1 + len(part) > max_len:
            lines.append(buf)
            buf = part
        else:
            buf = f"{buf} {part}" if buf else part
    if buf:
        lines.append(buf)
    return "\n".join(lines) if lines else text


def synthesize_prayer(model, segments, voice: str, speed: float, mp3_path: Path, json_path: Path, bitrate: str):
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    wav_path = mp3_path.with_suffix(".wav")

    audio_parts = []
    timeline = []
    sr = 24000
    cursor_samples = 0

    for seg in segments:
        seg_audio = []
        chunked_text = split_for_kokoro(seg["text"])
        for r in model.generate(text=chunked_text, voice=voice, lang_code="e", speed=speed):
            arr = np.asarray(r.audio, dtype=np.float32).squeeze()
            if arr.ndim == 0 or arr.size == 0:
                continue
            if hasattr(r, "sample_rate") and r.sample_rate:
                sr = int(r.sample_rate)
            seg_audio.append(arr)

        if not seg_audio:
            continue

        spoken = np.concatenate(seg_audio)
        start_sec = round(cursor_samples / sr, 2)
        cursor_samples += len(spoken)
        end_sec = round(cursor_samples / sr, 2)
        audio_parts.append(spoken)

        timeline.append({
            "i": seg["i"],
            "s": start_sec,
            "e": end_sec,
            "sec": seg["section"],
        })

        pause_sec = 0.65 if seg["is_heading"] else 0.35
        pause_arr = np.zeros(int(sr * pause_sec), dtype=np.float32)
        audio_parts.append(pause_arr)
        cursor_samples += len(pause_arr)

    if not audio_parts:
        return None

    full_audio = np.concatenate(audio_parts)
    duration = round(len(full_audio) / sr, 2)
    sf.write(wav_path, full_audio, sr)
    encode_mp3(wav_path, mp3_path, bitrate)
    wav_path.unlink(missing_ok=True)

    meta = {
        "v": 1,
        "voice": voice,
        "duration": duration,
        "segments": timeline,
    }
    json_path.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return duration


def rebuild_month_manifest(month_audio_dir: Path, month_key: str):
    """Scan generated MP3+JSON pairs for a month and write audio/<YYYY>/<mes>/manifest.json."""
    tracks = {}
    if month_audio_dir.exists():
        for day_dir in sorted(month_audio_dir.iterdir()):
            if not day_dir.is_dir() or not re.fullmatch(r"\d{2}", day_dir.name):
                continue
            for hour_dir in sorted(day_dir.iterdir()):
                if not hour_dir.is_dir() or hour_dir.name not in ALL_HOURS:
                    continue
                voices = sorted(
                    p.stem
                    for p in hour_dir.glob("*.mp3")
                    if p.with_suffix(".json").exists()
                )
                if voices:
                    tracks[f"{day_dir.name}/{hour_dir.name}"] = voices

    manifest = {
        "v": 1,
        "month": month_key,
        "updated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "tracks": tracks,
    }
    month_audio_dir.mkdir(parents=True, exist_ok=True)
    manifest_path = month_audio_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return manifest_path, len(tracks)


def parse_args():
    p = argparse.ArgumentParser(description="Batch-generate Kokoro-82M Spanish prayer MP3s + timestamps.")
    p.add_argument("--month", required=True, help="Target month in YYYY/mes format, e.g. 2027/ene")
    p.add_argument("--days", default="", help="Optional comma-separated day numbers, e.g. 01,02,06")
    p.add_argument("--hours", default=",".join(DEFAULT_HOURS), help="Comma-separated hours or 'all'")
    p.add_argument("--voices", default=",".join(DEFAULT_VOICES), help="Comma-separated Kokoro voices (default: em_alex,ef_dora)")
    p.add_argument("--speed", type=float, default=0.92, help="Speech speed (default: 0.92)")
    p.add_argument("--bitrate", default="48k", help="MP3 bitrate (default: 48k mono)")
    p.add_argument("--out-dir", default=str(DEFAULT_OUT), help="Output staging directory (default: .audio-out)")
    p.add_argument("--force", action="store_true", help="Regenerate existing MP3/JSON files")
    return p.parse_args()


def main():
    args = parse_args()
    if not re.fullmatch(r"\d{4}/(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)", args.month):
        sys.exit(f"Invalid --month format: {args.month} (expected YYYY/mes)")

    month_dist_dir = DIST_SYNC / args.month
    if not month_dist_dir.exists():
        sys.exit(f"Built directory not found: {month_dist_dir}. Run `sh scripts/build.sh` first.")

    hours = ALL_HOURS if args.hours.strip().lower() == "all" else [h.strip().lower() for h in args.hours.split(",") if h.strip()]
    voices = [v.strip() for v in args.voices.split(",") if v.strip()]
    day_filter = {d.strip().zfill(2) for d in args.days.split(",") if d.strip()} if args.days else None

    jobs = []
    for day_dir in sorted(month_dist_dir.iterdir()):
        if not day_dir.is_dir() or not re.fullmatch(r"\d{2}", day_dir.name):
            continue
        if day_filter and day_dir.name not in day_filter:
            continue
        for hour in hours:
            src_html = day_dir / f"{hour}.htm"
            if src_html.exists():
                jobs.append((day_dir.name, hour, src_html))

    if not jobs:
        sys.exit("No matching prayer HTML files found.")

    out_month_dir = Path(args.out_dir) / "audio" / args.month
    print(f"Target: {args.month} | {len(jobs)} prayer pages × {len(voices)} voices = {len(jobs) * len(voices)} tracks")
    print(f"Output: {out_month_dir} | bitrate={args.bitrate} | speed={args.speed}")

    t0 = time.time()
    print(f"Loading {MODEL_ID} ...")
    model = load_model(MODEL_ID)
    print(f"Model loaded in {time.time() - t0:.1f}s\n")

    generated = 0
    skipped = 0
    total_audio_sec = 0.0
    total_gen_sec = 0.0

    for day, hour, src_html in jobs:
        segments = None
        for voice in voices:
            mp3_path = out_month_dir / day / hour / f"{voice}.mp3"
            json_path = out_month_dir / day / hour / f"{voice}.json"
            if not args.force and mp3_path.exists() and json_path.exists():
                skipped += 1
                continue

            if segments is None:
                segments = extract_prayer_segments(src_html)
                if not segments:
                    print(f"WARN: no readable segments in {src_html}")
                    break

            s0 = time.time()
            dur = synthesize_prayer(model, segments, voice, args.speed, mp3_path, json_path, args.bitrate)
            elapsed = time.time() - s0
            if dur:
                generated += 1
                total_audio_sec += dur
                total_gen_sec += elapsed
                kb = mp3_path.stat().st_size / 1024
                print(
                    f"OK {args.month}/{day}/{hour}/{voice}.mp3 | {dur:5.1f}s | {kb:6.0f} KB | "
                    f"gen {elapsed:4.1f}s (RTF {elapsed/dur:.2f}x) | {len(segments)} segs"
                )

    manifest_path, track_count = rebuild_month_manifest(out_month_dir, args.month)
    print(
        f"\n=== SUMMARY ===\n"
        f"Generated: {generated}, Skipped: {skipped}\n"
        f"Total audio: {total_audio_sec/60:.1f} min | Gen time: {total_gen_sec/60:.1f} min\n"
        f"Manifest: {manifest_path} ({track_count} prayer tracks indexed)"
    )


if __name__ == "__main__":
    main()
