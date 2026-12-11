"""Build the offline noun lookup vocabulary from a local CC-CEDICT gzip file."""
import collections
import gzip
import re
import sys
from pathlib import Path

entries = collections.defaultdict(set)
counters = collections.defaultdict(set)
primary = {}
with gzip.open(sys.argv[1], "rt", encoding="utf-8") as source:
    for line in source:
        row = re.match(r"\S+ (\S+) \[.*?\] /(.+)/", line)
        if not row:
            continue
        word, gloss = row.groups()
        if any(mark in gloss for mark in ("fig.", "surname ", "variant of", "abbr. for")):
            continue
        for classifiers in re.findall(r"CL:([^/)]+)", gloss):
            counters[word].update(re.findall(r"([\u3400-\u9fff])\[", classifiers))
        for definition in gloss.split("/"):
            definition = re.sub(r"\([^)]*\)", "", definition).strip()
            for term in definition.split(";"):
                term = term.lower().strip()
                if re.fullmatch(r"[a-zé][a-zé -]{1,29}", term) and not term.startswith(("to ", "cl", "see ")):
                    entries[word].add(term)
                    primary.setdefault(word, term)

# Shared measure words distinguish, for example, a book from a secretary.
# A compound inherits a measure word only from translations with explicit evidence.
by_gloss = collections.defaultdict(set)
for word, labels in entries.items():
    for label in labels:
        by_gloss[label].update(counters[word])
groups = collections.defaultdict(set)
for word, labels in entries.items():
    measures = counters[word] or by_gloss[primary[word]]
    for size in range(1, min(len(word), 5) + 1):
        head = word[-size:]
        for measure in measures & counters.get(head, set()):
            groups[measure, head].add(word)

aliases = collections.defaultdict(set)
for word, labels in entries.items():
    for label in labels:
        aliases[label].add(word)

target = Path(__file__).resolve().parents[1] / "memora-server/src/main/resources/search/nouns.tsv.gz"
with gzip.GzipFile(str(target), "wb", mtime=0) as out:
    for (measure, head), family in sorted(groups.items()):
        if not 1 < len(family) <= 100:
            continue
        translations = {primary[w] for w in family}
        translations.update(term for term in entries[head] if any(
            term in entries[w] for w in family if w != head))
        related = set(family) | translations
        for term in translations:
            related.update(w for w in aliases[term] if measure in counters.get(w, set()))
        # A single Han character inside a different word is weak evidence.
        # Keep the bare head as a standalone word or in an explicitly named compound.
        related.discard(head)
        labels = sorted(t for t in related if len(t) > 1)
        roots = ",".join(sorted(term for term in entries[head] if term in translations))
        out.write(("\t".join([measure, head, roots, *labels]) + "\n").encode())
