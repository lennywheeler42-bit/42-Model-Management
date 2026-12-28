"""Cuts the website's hero videos from the agency's B-roll.

  python -I scripts/media/hero-videos.py <clips folder> <work folder> [edit ...]

Clips are Google Drive "42ModelManagement/B-Roll Footage", named by the last part of
the file name (IMG_0299.MOV -> 0299.mov). Every edit is written twice into
public/media/hero: <edit>-wide (1920x1080) and <edit>-tall (1080x1920, phones), each
with its first frame as the poster. All of it is graded to one black and white.
Bump VERSION when a video changes: the files are cached for a year.
"""
import hashlib, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

VERSION = "v1"
CLIPS, WORK = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[2] / "public" / "media" / "hero"
GRADE = "format=gray,curves=all='0/0 0.22/0.11 0.5/0.37 0.75/0.64 1/0.93',format=yuv420p"
SIZE = {"wide": (1920, 1080), "tall": (1080, 1920)}


def s(clip, start, fx=.5, fy=.5, zoom=1.0):
    """A shot: clip, start second, where the crop sits (0-1 of the spare room), zoom."""
    return (clip, start, fx, fy, zoom)


# An edit is a list of (seconds, shots). One shot fills the frame; two or three sit side
# by side as full-height panels. "fade" is the dissolve between segments (0 = hard cut).
EDITS = {
    # Three walks side by side whose panels change one after another, then full frame.
    "home": dict(fade=0, wide=[
        (1.6, [s("0301", 0.1), s("0299", 48.2), s("0302", 3.6)]),
        (1.0, [s("0299", 65.0), s("0299", 49.8), s("0302", 5.2)]),
        (1.0, [s("0299", 66.0), s("0298", 16.4), s("0302", 6.2)]),
        (1.4, [s("0299", 67.0), s("0298", 17.4), s("0301", 3.4)]),
        (2.4, [s("0301", 3.0, fy=.09)]),
        (1.8, [s("0299", 50.0, fy=.04)]),
        (1.4, [s("0301", 4.2, fy=.86)]),
        (2.0, [s("0301", 20.6, fy=.03)]),
        (2.4, [s("0299", 14.4), s("0301", 18.2), s("0299", 78.4)]),
    ], tall=[(2.4, [s("0301", 0.1)]), (2.0, [s("0299", 49.4)]), (2.2, [s("0302", 4.6)]), (2.2, [s("0299", 65.4)]),
             (2.2, [s("0298", 16.2)]), (2.2, [s("0301", 3.4)])]),
    # The line-up, then models in pairs.
    "models": dict(fade=0, wide=[
        (2.2, [s("0299", 4.0, fy=.28)]),
        (2.4, [s("0298", 3.6, fy=.12), s("0299", 14.6, fy=.2)]),
        (2.4, [s("0299", 65.2, fy=.25), s("0302", 5.0, fy=.12)]),
        (2.2, [s("0301", 20.4, fy=.03)]),
        (2.4, [s("0299", 49.4, fy=.08), s("0299", 78.6, fy=.35)]),
        (2.4, [s("0297", 1.2)]),
    ], tall=[(2.0, [s("0299", 5.0)]), (2.2, [s("0298", 4.0)]), (2.2, [s("0299", 15.0)]), (2.2, [s("0302", 5.0)]),
             (2.2, [s("0299", 65.4)]), (2.2, [s("0301", 20.2)])]),
    # Long dissolves from walk to walk.
    "women": dict(fade=.7, wide=[
        (2.9, [s("0301", 0.0, fy=.10)]), (3.2, [s("0301", 3.0, fy=.09)]), (2.8, [s("0298", 4.8, fy=.13)]),
        (2.4, [s("0301", 4.2, fy=.86)]), (3.0, [s("0302", 6.2, fy=.04)]), (2.8, [s("0301", 20.0, fy=.04)]),
    ], tall=[(2.9, [s("0301", 0.0)]), (3.0, [s("0302", 4.4)]), (2.8, [s("0298", 4.0)]), (3.0, [s("0299", 30.6)]),
             (2.8, [s("0301", 3.2)]), (2.8, [s("0301", 20.0)])]),
    # One walk echoed across three panels half a second apart, then hard cuts.
    "men": dict(fade=0, wide=[
        (2.8, [s("0299", 48.0), s("0299", 48.5), s("0299", 49.0)]),
        (2.0, [s("0299", 66.4, fy=.22)]), (1.8, [s("0299", 19.4, fy=.21)]),
        (2.4, [s("0299", 13.6), s("0299", 14.1), s("0299", 14.6)]),
        (1.8, [s("0299", 50.0, fy=.04)]), (2.2, [s("0050", 28.0, fx=.0, fy=.0, zoom=1.35)]),
        (2.4, [s("0299", 64.4), s("0299", 64.9), s("0299", 65.4)]),
    ], tall=[(2.4, [s("0299", 49.0)]), (2.2, [s("0299", 65.8)]), (2.2, [s("0299", 15.2)]), (1.8, [s("0299", 19.4)]),
             (2.2, [s("0050", 28.0, fx=.35)]), (2.0, [s("0299", 67.0)])]),
    # The class together: no one person is singled out on the teens boards.
    "teens": dict(fade=.4, wide=[
        (2.6, [s("0297", 0.2)]), (2.2, [s("0305", 3.6, fy=.36)]), (2.6, [s("0345", 0.4, fy=.22)]),
        (2.8, [s("0299", 4.4, fy=.28)]), (2.6, [s("0046", 5.0, fx=.9, fy=.7, zoom=1.35)]), (2.6, [s("0297", 4.2)]),
    ], tall=[(2.4, [s("0299", 4.6)]), (2.2, [s("0305", 8.6)]), (2.6, [s("0345", 0.4)]), (2.6, [s("0297", 1.0, fx=.62)]),
             (2.4, [s("0305", 3.6)])]),
    # On camera: the rig beside people reading for it.
    "commercial": dict(fade=0, wide=[
        (2.4, [s("0347", 5.6, fy=.28)]),
        (2.6, [s("0344", 0.6, fy=.35), s("0054", 26.0, fx=.8, fy=.15)]),
        (2.2, [s("0050", 44.0, fx=.0, fy=.0, zoom=1.35)]),
        (2.4, [s("0345", 0.4, fy=.22)]),
        (2.6, [s("0052", 0.4, fy=.45), s("0347", 12.0, fy=.35)]),
        (2.4, [s("0054", 42.4, fy=.03)]),
    ], tall=[(2.2, [s("0347", 5.6)]), (2.4, [s("0054", 30.0)]), (2.2, [s("0345", 0.4)]), (2.4, [s("0050", 44.0, fx=.36)]),
             (2.2, [s("0344", 0.8)]), (2.2, [s("0052", 0.6)])]),
    # Coaching: watching, listening, taking direction.
    "development": dict(fade=.6, wide=[
        (3.0, [s("0049", 9.0)]), (3.0, [s("0067", 8.6)]), (2.4, [s("0305", 19.6, fy=.12)]),
        (3.0, [s("0061", 7.0)]), (3.0, [s("0297", 1.6)]), (2.8, [s("0050", 14.0)]),
    ], tall=[(2.8, [s("0049", 9.0, fx=.42)]), (2.4, [s("0305", 19.6)]), (2.8, [s("0067", 8.6, fx=.55)]),
             (2.6, [s("0305", 3.2)]), (2.8, [s("0050", 14.0, fx=.43)])]),
    # The camera itself, no people: behind model profiles, sign-in and the 404 page.
    "studio": dict(fade=.8, wide=[
        (3.6, [s("0347", 5.2, fy=.28)]), (3.2, [s("0344", 0.4, fy=.28)]), (3.4, [s("0347", 1.2, fy=.30)]),
        (3.4, [s("0345", 0.4, fy=.22)]), (3.6, [s("0347", 11.6, fy=.30)]),
    ], tall=[(3.6, [s("0347", 5.2)]), (3.2, [s("0344", 0.4)]), (3.4, [s("0347", 1.2)]), (3.4, [s("0345", 0.4)]),
             (3.6, [s("0347", 11.6)])]),
}


def run(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)


def shot(job):
    (clip, start, fx, fy, zoom), seconds, w, h = job
    key = hashlib.sha1(repr((job, GRADE)).encode()).hexdigest()[:16]
    path = WORK / f"{key}.mp4"
    if not path.exists():
        temp = WORK / f"{key}.part.mp4"
        crop = (f"crop='min(iw,ih*{w}/{h})/{zoom}':'min(ih,iw*{h}/{w})/{zoom}'"
                f":'(iw-ow)*{fx}':'(ih-oh)*{fy}'")
        run("-threads", 3, "-ss", start, "-i", CLIPS / f"{clip}.mov", "-t", seconds, "-an", "-map_metadata", -1,
            "-vf", f"{crop},scale={w}:{h}:flags=lanczos,fps=24,setsar=1,{GRADE}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", 12, temp)
        temp.replace(path)
    return path


def panels(count, width):
    """Panel widths with a 4 px line between them, all even."""
    each = (width - 4 * (count - 1)) // count // 2 * 2
    return [each] * (count - 1) + [width - (each + 4) * (count - 1)]


def jobs(edit, shape):
    w, h = SIZE[shape]
    return [[(one, seconds, pw, h) for one, pw in zip(shots, panels(len(shots), w))] for seconds, shots in EDITS[edit][shape]]


def assemble(task):
    edit, shape = task
    w, h = SIZE[shape]
    fade, inputs, graph, joined, n = EDITS[edit]["fade"], [], [], [], 0
    for index, segment in enumerate(jobs(edit, shape)):
        x, stack = 0, f"color=black:s={w}x{h}:r=24:d={segment[0][1]}[b{index}];"
        last = f"b{index}"
        for one in segment:
            inputs += ["-i", shot(one)]
            stack += f"[{last}][{n}:v]overlay={x}:0:shortest=1[o{n}];"
            last, x, n = f"o{n}", x + one[2] + 4, n + 1
        graph.append(f"{stack}[{last}]trim=duration={segment[0][1]},settb=1/24,setpts=N,fps=24,format=yuv420p[g{index}];")
        joined.append(segment[0][1])
    if fade:
        last, at = "g0", joined[0]
        for index in range(1, len(joined)):
            graph.append(f"[{last}][g{index}]xfade=transition=fade:duration={fade}:offset={at - fade:.3f}[x{index}];")
            last, at = f"x{index}", at + joined[index] - fade
        graph.append(f"[{last}]null[v]")
    else:
        graph.append("".join(f"[g{i}]" for i in range(len(joined))) + f"concat=n={len(joined)}:v=1[v]")
    graph.append(";[v]setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[out]")
    name = OUT / f"{edit}-{shape}-{VERSION}"
    run(*inputs, "-filter_complex", "".join(graph), "-map", "[out]", "-map_metadata", -1, "-c:v", "libx264", "-preset", "slow", "-crf", 27,
        "-maxrate", "3500k", "-bufsize", "7000k", "-pix_fmt", "yuv420p", "-threads", 4, "-movflags", "+faststart", f"{name}.mp4")
    run("-i", f"{name}.mp4", "-frames:v", 1, "-q:v", 4, f"{name}.jpg")
    return f"{name.name} {sum(joined) - fade * (len(joined) - 1):.1f}s {Path(f'{name}.mp4').stat().st_size / 1e6:.1f} MB"


if __name__ == "__main__":
    edits = sys.argv[3:] or list(EDITS)
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    tasks = [(edit, shape) for edit in edits for shape in SIZE]
    every = {one for edit, shape in tasks for segment in jobs(edit, shape) for one in segment}
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(shot, every))
    with ThreadPoolExecutor(3) as pool:
        for line in pool.map(assemble, tasks):
            print(line, flush=True)
