"""Cuts the website's hero videos from the agency's B-roll.

  python -I scripts/media/hero-videos.py <clips folder> <work folder> [edit ...]

Clips are Google Drive "42ModelManagement/B-Roll Footage", named by the last part of
the file name (IMG_0299.MOV -> 0299.mov); the home edit uses the finished films in "Production Videos":
"0608 (1)(1).mov" as city0608.mov, "2 42modelmanagement luxe(1).mp4" as luxe2.mp4 and
"Sierra Unapologetic.mov" as sierra.mov. Every edit is written twice into
public/media/hero: <edit>-wide (1920x1080) and <edit>-tall (1080x1920, phones), each
with its first frame as the poster. Graded to one black and white, except home, which keeps the films' colour. Needs opencv-python for the 60 frames a second.
The home page also gets <edit>-max (2560x1440, large and high-density screens), at 60
frames a second. Bump the version when a video changes: the files are cached for a year.
"""
import hashlib, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

VERSION = "v1"
VERSIONS = {"home": "v2"}  # the edits that have changed since
CLIPS, WORK = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[2] / "public" / "media" / "hero"
GRADE = "format=gray,curves=all='0/0 0.22/0.11 0.5/0.37 0.75/0.64 1/0.93',format=yuv420p"
# The production films are already graded in colour: these only settle them behind the page's text.
CITY = "eq=contrast=1.05:saturation=.92,format=yuv420p"
BEAUTY = "eq=contrast=1.16:brightness=.015:saturation=1.25:gamma=1.06,colorbalance=rm=.05:gm=-.035:bm=.02:rh=.03:gh=-.02,format=yuv420p"
STUDIO = "curves=all='0/0 0.5/0.38 0.8/0.66 1/0.85',format=yuv420p"
GRADES = {"city0608": CITY, "luxe2": BEAUTY, "sierra": STUDIO}
SIZE = {"max": (2560, 1440), "wide": (1920, 1080), "tall": (1080, 1920)}
# libx264 quality and ceiling: 60 frames a second and 1440p need more than the 24 fps edits.
RATE = {"max": (23, 8000), "wide": (23, 4800), "tall": (24, 4500)}


def s(clip, start, fx=.5, fy=.5, zoom=1.0):
    """A shot: clip, start second, where the crop sits (0-1 of the spare room, or an
    expression of t to follow someone), zoom."""
    return (clip, start, fx, fy, zoom)


# An edit is a list of (seconds, shots). One shot fills the frame; two or three sit side
# by side as full-height panels. "fade" is the dissolve between segments (0 = hard cut);
# "loop" dissolves the end into the start too; "smooth" makes it 60 frames a second.
EDITS = {
    # Three films back to back, in the owner's order (2026-12-30): Unapologetic (white
    # studio), City Of Her (skyline), Beauty (blue light, without the product). The zoom on
    # two studio shots crops that film's own black edges.
    "home": dict(fade=0, smooth=True, wide=[
        (2.1, [s("sierra", 6.2, fx=.37, fy=.3, zoom=1.15)]), (1.8, [s("sierra", 28.0, fx=0, fy=1, zoom=1.16)]),
        (2.2, [s("sierra", 36.5)]), (1.8, [s("sierra", 26.1, fx=0, fy=1, zoom=1.16)]), (2.4, [s("sierra", 63.9)]),
        (2.2, [s("city0608", 63.3)]), (1.8, [s("city0608", 68.9)]), (2.2, [s("city0608", 78.0)]),
        (2.4, [s("city0608", 37.0)]), (2.4, [s("city0608", 85.4)]),
        (1.1, [s("luxe2", 20.28)]), (1.8, [s("luxe2", 3.0)]), (2.0, [s("luxe2", 22.2)]),
        (1.3, [s("luxe2", 5.7)]), (.85, [s("luxe2", 1.75)]),
    ], tall=[
        (2.1, [s("sierra", 6.2, fx="(.9-.3*t)")]), (1.8, [s("sierra", 28.0, fx=.42, fy=1, zoom=1.16)]),
        (2.2, [s("sierra", 36.5, fx=.5)]), (1.8, [s("sierra", 26.1, fx=.45, fy=1, zoom=1.16)]), (2.4, [s("sierra", 63.9, fx=.56)]),
        (2.2, [s("city0608", 63.5, fx=.5)]), (1.8, [s("city0608", 68.9, fx=.51)]), (2.2, [s("city0608", 78.0, fx=.45)]),
        (2.4, [s("city0608", 37.0, fx=.39)]), (2.4, [s("city0608", 85.4, fx=.57)]),
        (1.1, [s("luxe2", 20.28, fx=.42)]), (1.8, [s("luxe2", 3.0, fx=.52)]), (2.0, [s("luxe2", 22.2, fx=.42)]),
        (1.3, [s("luxe2", 5.7, fx=.33)]), (.85, [s("luxe2", 1.75, fx="(.2+.32*t)")]),
    ]),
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
    (clip, start, fx, fy, zoom), seconds, w, h, smooth = job
    key = hashlib.sha1(repr(job).encode()).hexdigest()[:16]
    path = WORK / f"{key}.mp4"
    if not path.exists():
        temp = WORK / f"{key}.part.mp4"
        crop = (f"crop='min(iw,ih*{w}/{h})/{zoom}':'min(ih,iw*{h}/{w})/{zoom}'"
                f":'(iw-ow)*{fx}':'(ih-oh)*{fy}'")
        source = ["-threads", 3, "-ss", start, "-i", next(CLIPS.glob(f"{clip}.m*")), "-t", seconds, "-an", "-map_metadata", -1]
        look = f"{crop},scale={w}:{h}:flags=lanczos,%ssetsar=1,{GRADES.get(clip, GRADE)}"
        if smooth:
            smoothed(source, look % "" + ",unsharp=5:5:.35:5:5:0", seconds, w, h, temp)
        else:
            run(*source, "-vf", look % "fps=24,", "-c:v", "libx264", "-preset", "veryfast", "-crf", 12, temp)
        temp.replace(path)
    return path


def smoothed(source, look, seconds, w, h, out):
    """Writes a shot at 60 frames a second. The films repeat frames (24 fps in a 30 fps
    file); the repeats are dropped, the rest spaced evenly, and the frames between two
    are made by following the movement from both sides (optical flow)."""
    import cv2
    import numpy as np
    rgb = ["-f", "rawvideo", "-pix_fmt", "bgr24"]

    def frames(view, w, h):
        process = subprocess.Popen([*map(str, ["ffmpeg", "-v", "error", *source, "-vf", f"{view},scale=in_color_matrix=bt709:in_range=tv,format=bgr24",
                                               "-fps_mode", "passthrough", *rgb, "-"])], stdout=subprocess.PIPE)
        while len(data := process.stdout.read(w * h * 3)) == w * h * 3:
            yield np.frombuffer(data, np.uint8).reshape(h, w, 3)
        process.wait()

    change, before = [], None
    for frame in frames("scale=640:360:flags=area", 640, 360):  # the whole picture: a moving crop would hide a repeat
        frame = frame.astype(np.int16)
        change.append(1e9 if before is None else float(np.abs(frame - before).mean()))
        before = frame
    limit = max(.1, .12 * float(np.median(change)))
    keep = [value >= limit for value in change]
    unique, total = sum(keep), round(seconds * 60)
    step = unique / total

    grid = np.stack(np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)), -1)
    fw, fh = w // 2, h // 2
    grey = lambda frame: cv2.cvtColor(cv2.resize(frame, (fw, fh), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)

    def flow(a, b):
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        return cv2.resize(dis.calc(a, b, None), (w, h), interpolation=cv2.INTER_LINEAR) * 2

    writer = subprocess.Popen([*map(str, ["ffmpeg", "-v", "error", "-y", *rgb, "-s", f"{w}x{h}", "-r", 60, "-i", "-", "-vf",
                                          "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
                                          "-crf", 12, "-threads", 3, out])], stdin=subprocess.PIPE)
    source_frames = (frame for frame, wanted in zip(frames(look, w, h), keep) if wanted)
    first = next(source_frames)
    pair, index, flows = [first, next(source_frames, first)], 0, None
    for n in range(total):
        at = n * step
        while index < int(at):
            pair, index, flows = [pair[1], next(source_frames, pair[1])], index + 1, None
        t = at - int(at)
        if t < .02:
            result = pair[0]
        else:
            if flows is None:
                a, b = grey(pair[0]), grey(pair[1])
                flows = flow(a, b), flow(b, a)
            forward, back = flows
            from_a = grid - t * (1 - t) * forward + t * t * back
            from_b = grid + (1 - t) ** 2 * forward - t * (1 - t) * back
            near = cv2.remap(pair[0], from_a, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
            far = cv2.remap(pair[1], from_b, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
            result = cv2.addWeighted(near, 1 - t, far, t, 0)
        writer.stdin.write(result.tobytes())
    writer.stdin.close()
    if writer.wait():
        raise RuntimeError(f"could not write {out}")


def panels(count, width):
    """Panel widths with a 4 px line between them, all even."""
    each = (width - 4 * (count - 1)) // count // 2 * 2
    return [each] * (count - 1) + [width - (each + 4) * (count - 1)]


def jobs(edit, shape):
    w, h = SIZE[shape]
    smooth = EDITS[edit].get("smooth", False)
    return [[(one, seconds, pw, h, smooth) for one, pw in zip(shots, panels(len(shots), w))] for seconds, shots in EDITS[edit]["wide" if shape == "max" else shape]]


def assemble(task):
    edit, shape = task
    w, h = SIZE[shape]
    smooth = EDITS[edit].get("smooth")
    fps = 60 if smooth else 24
    fade, inputs, graph, joined, n = EDITS[edit]["fade"], [], [], [], 0
    for index, segment in enumerate(jobs(edit, shape)):
        x, stack = 0, f"color=black:s={w}x{h}:r={fps}:d={segment[0][1]}[b{index}];"
        last = f"b{index}"
        for one in segment:
            inputs += ["-i", shot(one)]
            stack += f"[{last}][{n}:v]overlay={x}:0:shortest=1[o{n}];"
            last, x, n = f"o{n}", x + one[2] + 4, n + 1
        graph.append(f"{stack}[{last}]trim=duration={segment[0][1]},settb=1/{fps},setpts=N,fps={fps},format=yuv420p[g{index}];")
        joined.append(segment[0][1])
    if fade:
        last, at = "g0", joined[0]
        for index in range(1, len(joined)):
            graph.append(f"[{last}][g{index}]xfade=transition=fade:duration={fade}:offset={at - fade:.3f}[x{index}];")
            last, at = f"x{index}", at + joined[index] - fade
        if EDITS[edit].get("loop"):
            graph.append(f"[{last}]split[a][b];[a]trim=start={fade},setpts=PTS-STARTPTS[a1];[b]trim=end={fade},setpts=PTS-STARTPTS[b1];"
                         f"[a1][b1]xfade=transition=fade:duration={fade}:offset={at - 2 * fade:.3f}[v]")
        else:
            graph.append(f"[{last}]null[v]")
    else:
        graph.append("".join(f"[g{i}]" for i in range(len(joined))) + f"concat=n={len(joined)}:v=1[v]")
    graph.append(";[v]setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[out]")
    quality, ceiling = RATE[shape] if smooth else (27, 3500)
    name = OUT / f"{edit}-{shape}-{VERSIONS.get(edit, VERSION)}"
    run(*inputs, "-filter_complex", "".join(graph), "-map", "[out]", "-map_metadata", -1, "-c:v", "libx264", "-preset", "slow", "-crf", quality,
        "-maxrate", f"{ceiling}k", "-bufsize", f"{ceiling * 2}k", "-pix_fmt", "yuv420p", "-threads", 4, "-movflags", "+faststart", f"{name}.mp4")
    run("-i", f"{name}.mp4", "-frames:v", 1, "-q:v", 4, f"{name}.jpg")
    return f"{name.name} {sum(joined) - fade * (len(joined) - (0 if EDITS[edit].get('loop') else 1)):.1f}s {Path(f'{name}.mp4').stat().st_size / 1e6:.1f} MB"


if __name__ == "__main__":
    edits = sys.argv[3:] or list(EDITS)
    WORK.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    tasks = [(edit, shape) for edit in edits for shape in SIZE if shape != "max" or EDITS[edit].get("smooth")]
    every = {one for edit, shape in tasks for segment in jobs(edit, shape) for one in segment}
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(shot, every))
    with ThreadPoolExecutor(3) as pool:
        for line in pool.map(assemble, tasks):
            print(line, flush=True)
