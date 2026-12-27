"""Convert personsall.csv and spousesall.tab to UTF-8 GEDCOM 7.0.

python3 scripts/to_gedcom.py [--data-dir data] [-o .family-data/family.ged]
Use -o .family-data/family.gedzip to include photos from data/media/.
Name photos by person ID, e.g. 34.jpg or 34-2.png for a second photo.
Includes private notes and contact details. Column numbers are 1-based.
"""
import argparse
import csv
import re
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split()


def rows(path, encoding, delimiter, width, key):
    seen = set()
    with path.open(encoding=encoding, newline="") as source:
        for n, fields in enumerate(csv.reader(source, delimiter=delimiter, strict=True), 1):
            if len(fields) != width:
                raise ValueError(f"{path} row {n}: expected {width} fields, got {len(fields)}")
            row = [""] + [s.strip(" \t") for s in fields]
            if not row[key].isdecimal() or row[key] in seen:
                raise ValueError(f"{path} row {n}: invalid or duplicate ID {row[key]!r}")
            seen.add(row[key])
            yield row


def date(value):
    if not value:
        return ""
    d = datetime.strptime(value, "%m/%d/%Y")
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def photos(directory):
    types = {"jpg": "jpeg", "jpeg": "jpeg", "png": "png", "gif": "gif", "webp": "webp"}
    if not directory.exists():
        return
    for path in sorted(directory.iterdir()):
        if path.name.startswith("."):
            continue
        kind = types.get(path.suffix[1:].lower())
        if (not kind or not re.fullmatch(r"[0-9]+(-[0-9]+)?", path.stem)
                or path.is_symlink() or not path.is_file()):
            raise ValueError(f"Expected a local ID[-number].jpg/png/gif/webp file: {path}")
        yield path.stem.split("-")[0], path, f"image/{kind}"


def convert(directory, media=()):
    people = {p[31]: p for p in rows(directory / "personsall.csv", "utf-16", ",", 61, 31)}
    spouses = rows(directory / "spousesall.tab", "utf-8-sig", "\t", 21, 14)
    if not people:
        raise ValueError("Empty person export")
    families = {}
    partners = defaultdict(list)
    origins = {}
    missing = {}

    # Group reciprocal rows together. Never guess a second parent from a marriage.
    def family(*ids):
        key = tuple(sorted(i for i in ids if i))
        if len(set(key)) != len(key):
            raise ValueError(f"Duplicate partner in {key}")
        if key not in families:
            fid = f"@F{len(families) + 1}@"
            families[key] = (fid, [], [])
            for i in key:
                if not i.isdecimal():
                    raise ValueError(f"Invalid person reference: {i!r}")
                if i not in people:
                    missing[i] = None
                partners[i].append(fid)
        return families[key]

    for s in spouses:
        if not s[6] or not s[7]:
            raise ValueError(f"Missing partner on spouse row {s[14]}")
        family(s[6], s[7])[1].append(s)
    for i, p in people.items():
        if p[18] or p[35]:
            if i in (p[18], p[35]):
                raise ValueError(f"Self-parent link for {i}")
            fid, _, children = family(p[18], p[35])
            children.append(i)
            origins[i] = fid

    lines = ["0 HEAD", "1 GEDC", "2 VERS 7.0"]
    lines.append("1 SCHMA")
    for tag in ("_BFBIRTH", "_BFSEX"):
        lines.append(f"2 TAG {tag} https://branchfolk.com/gedcom/7/{tag}")
    objects = []
    links = defaultdict(list)
    for n, (person, path, mime) in enumerate(media, 1):
        if person not in people:
            raise ValueError(f"No source person {person} for {path}")
        links[person].append(f"1 OBJE @M{n}@")
        objects.extend([f"0 @M{n}@ OBJE", f"1 FILE media/{path.name}",
                        f"2 FORM {mime}", "3 MEDI PHOTO"])

    def text(level, tag, value):
        parts = value.replace("\x1d", "\n").replace("\x0b", "\n").strip().splitlines()
        for n, part in enumerate(parts):
            if part.startswith("@"):
                part = "@" + part
            prefix = f"{level} {tag}" if not n else f"{level + 1} CONT"
            lines.append(prefix + (" " + part if part else ""))

    def event(tag, when="", place=""):
        lines.append(f"1 {tag}" + ("" if when or place else " Y"))
        text(2, "DATE", when)
        text(2, "PLAC", place)

    for i in [*people, *missing]:
        lines.append(f"0 @I{i}@ INDI")
        if i in missing:
            print(f"Warning: missing person {i}; created unnamed placeholder", file=sys.stderr)
            text(1, "NOTE", f"Person {i} referenced but absent from personsall.csv.")
        else:
            p = people[i]
            if p[28] or p[21]:
                text(1, "NAME", f"/{p[28]}/{p[21]}" if p[28] else p[21])
                text(2, "GIVN", p[21])
                text(2, "SURN", p[28])
            if p[22]:
                text(1, "SEX", {"Female": "F", "Male": "M"}[p[22]])
            if p[13] or p[8]:
                event("BIRT", date(p[13]), p[8])
            if p[12] or p[4] == "Yes":
                event("DEAT", date(p[12]))
            text(1, "NOTE", p[36])
            for col, tag in ((45, "_BFBIRTH"), (23, "_BFSEX")):
                if p[col]:
                    text(1, tag, p[col])
            for col, label in [(9, "Death or burial details"), (42, "Affiliation"),
                               (5, "Ancestors"), (6, "Lineage"), (24, "Generation"),
                               (50, "Family branch")]:
                if p[col] and (col != 24 or p[col].isprintable()):
                    text(1, "NOTE", f"{label}: {p[col]}")
            if any(p[k].strip() for k in (1, 16, 29, 32)):
                lines.append("1 RESI")
                for k, tag in [(29, "ADDR"), (32, "PHON"), (16, "EMAIL"), (1, "WWW")]:
                    for value in p[k].split("\x1d"):
                        text(2, tag, value)
        if i in origins:
            lines.append(f"1 FAMC {origins[i]}")
        for fid in partners[i]:
            lines.append(f"1 FAMS {fid}")
        lines.extend(links[i])

    for ids, (fid, records, children) in families.items():
        lines.append(f"0 {fid} FAM")
        # Parent columns can be swapped. Prefer recorded sex for GEDCOM roles.
        roles = {}
        for i in ids:
            sex = people[i][22] if i in people else ""
            if sex:
                roles[i] = {"Male": "HUSB", "Female": "WIFE"}[sex]
        if len(set(roles.values())) != len(roles):
            raise ValueError(f"Ambiguous GEDCOM roles for {ids}")
        for i in ids:
            if i not in roles:
                roles[i] = "WIFE" if "HUSB" in roles.values() else "HUSB"
            lines.append(f"1 {roles[i]} @I{i}@")
        for tag, col in [("MARR", 11), ("DIV", 3)]:
            dates = {date(s[col]) for s in records if s[col]}
            if len(dates) > 1:
                raise ValueError(f"Conflicting {tag} dates for {ids}: {dates}")
            if dates or (tag == "DIV" and any(s[8] == "Yes" for s in records)):
                event(tag, next(iter(dates), ""))
        for value in dict.fromkeys(s[20] for s in records if s[20]):
            text(1, "NOTE", f"Marriage record (column 20): {value}")
        for i in sorted(children, key=lambda i: int(people[i][45] or sys.maxsize)):
            lines.append(f"1 CHIL @I{i}@")
    lines.extend(objects)
    lines.append("0 TRLR")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--media-dir", type=Path, help="GEDZIP photo folder (default: DATA_DIR/media)")
    parser.add_argument("-o", "--output", type=Path, default=ROOT / ".family-data/family.ged")
    args = parser.parse_args()
    inputs = ("personsall.csv", "spousesall.tab")
    if args.output.resolve() in {(args.data_dir / f).resolve() for f in inputs}:
        parser.error("Output would overwrite an input file")
    archive = args.output.suffix.lower() in (".gedzip", ".gdz")
    if args.media_dir and (not archive or not args.media_dir.is_dir()):
        parser.error("--media-dir requires an existing directory and .gedzip or .gdz output")
    media = list(photos(args.media_dir or args.data_dir / "media")) if archive else []
    ged = convert(args.data_dir, media)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if archive:
        with ZipFile(args.output, "w", compression=ZIP_DEFLATED) as z:
            z.writestr("gedcom.ged", ged)
            for _, path, _ in media:
                z.write(path, f"media/{path.name}")
        print(f"Bundled {len(media)} photos")
    else:
        args.output.write_text(ged, encoding="utf-8")
    individuals = ged.count("@ INDI\n")
    families = ged.count("@ FAM\n")
    print(f"{args.output}: {individuals} individuals, {families} families")


if __name__ == "__main__":
    main()
