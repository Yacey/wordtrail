"""Build sharded offline data from pinned ECDICT and Princeton WordNet distributions.

Inputs are downloaded explicitly; this script performs no network requests.
Usage: python3 scripts/build-dictionary.py /path/ecdict.csv /path/wordnet-db.tgz /path/ecdict-LICENSE
"""
import collections
import csv
import hashlib
import json
import pathlib
import re
import sys
import tarfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSV_SHA256 = "d0ce61e560b50d9905d20de3173aa3ca80950ce235bedd21c53e025cf9f38cb0"
WORDNET_SHA256 = "9b93831ae01771d02f360c1ebf3fe415ed2426a31f2201cb0943025c7403e79a"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def generate(csv_path, wordnet_path, ecdict_license):
    if CSV_SHA256 != "TO_BE_PINNED" and digest(csv_path) != CSV_SHA256:
        raise ValueError("ECDICT 输入文件校验不匹配")
    if WORDNET_SHA256 != "TO_BE_PINNED" and digest(wordnet_path) != WORDNET_SHA256:
        raise ValueError("WordNet 输入文件校验不匹配")
    with csv_path.open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    # ECDICT contains capitalized headwords such as Chinese, English and China.
    # Normalize the index before filtering, matching the runtime lookup key.
    for row in rows:
        row["word"] = row["word"].lower()
        row["exchange"] = row.get("exchange", "").lower()
    def readable(word):
        return bool(re.fullmatch(r"[a-z][a-z '-]{0,79}", word)) and len(word.split()) <= 8
    def frequency(row):
        values = [int(row.get(field) or 0) for field in ("bnc", "frq")]
        return min((n for n in values if n > 0), default=999999)
    def normalize(text):
        return text.replace("\\n", "\n").strip()
    selected = {}
    for row in rows:
        word = row["word"]
        if not readable(word) or not row["translation"]:
            continue
        selected[word] = row
    # Include the lemmas of inflected entries and common multiword expressions.
    all_words = {row["word"]: row for row in rows if readable(row["word"])}
    for row in list(selected.values()):
        match = re.search(r"(?:^|/)0:([^/]+)", row.get("exchange", ""))
        if match and match[1] in all_words:
            selected[match[1]] = all_words[match[1]]
    stop = set("a an the to of in on at by for with from and or as is be it one's someone something".split())
    phrase_index = collections.defaultdict(list)
    phrase_rows = []
    for row in rows:
        word = row["word"]
        if not readable(word) or not 2 <= len(word.split()) <= 4 or not row["translation"]:
            continue
        if re.match(r"\s*\[(?:医|化|法|计|经|电|机|网络)\]", row["translation"]):
            continue
        content = [token for token in word.split() if token not in stop]
        if not content or not all(t in selected and frequency(selected[t]) <= 15000 for t in content):
            continue
        # Prefer common dictionary expressions and short phrases, without generating new ones.
        phrase_rows.append(row)
    phrase_rows.sort(key=lambda r: (frequency(r), len(r["word"].split()), len(r["word"]), r["word"]))
    for row in phrase_rows:
        word = row["word"]
        tokens = [t for t in word.split() if t in selected and t not in stop]
        common_phrasal = len(word.split()) == 2 and word.split()[0] in selected and frequency(selected[word.split()[0]]) <= 10000 and word.split()[1] in {"up", "down", "in", "out", "on", "off", "over", "away", "back", "through", "about", "into", "after", "with", "for", "to", "at", "of", "from"}
        if common_phrasal or any(len(phrase_index[t]) < 6 for t in tokens):
            selected[word] = row
            for token in tokens:
                if len(phrase_index[token]) < 6:
                    phrase_index[token].append([word, normalize(row["translation"])[:500]])
    # Add authentic usage examples from WordNet; never fabricate an inflection or sentence.
    examples = collections.defaultdict(list)
    with tarfile.open(wordnet_path) as archive:
        for member in archive.getmembers():
            if not re.search(r"/dict/data\.(?:noun|verb|adj|adv)$", member.name):
                continue
            for raw in archive.extractfile(member):
                line = raw.decode("utf-8")
                if not line[:1].isdigit() or " | " not in line:
                    continue
                header, gloss = line.split(" | ", 1)
                parts = header.split()
                count = int(parts[3], 16)
                words = [parts[4 + 2 * i].replace("_", " ") for i in range(count)]
                quoted = re.findall(r'"([^"\n]{5,800})"', gloss)
                for word in words:
                    if word not in selected:
                        continue
                    variants = [word]
                    variants += [part.split(":", 1)[1] for part in selected[word].get("exchange", "").split("/") if ":" in part and part.split(":", 1)[0] in ("p", "d", "i", "3", "r", "t", "s")]
                    for sentence in quoted:
                        if not any(re.search(r"(?<![a-z])" + re.escape(v) + r"(?![a-z])", sentence.lower()) for v in variants):
                            continue
                        if sentence not in examples[word] and len(examples[word]) < 6:
                            examples[word].append(sentence)
        wordnet_license = "\n".join(line.rstrip() for line in archive.extractfile("package/LICENSE").read().decode("utf-8").splitlines()) + "\n"
    def shard_key(word):
        return word[:2] if re.match(r"[a-z]{2}", word) else word[:1] if re.match(r"[a-z]", word) else "_"
    shards = collections.defaultdict(lambda: {"entries": {}, "aliases": {}})
    # Empty prefixes must also exist: extension-resource fetches can reject
    # missing files instead of returning an HTTP 404 response.
    for prefix in ["_"] + list("abcdefghijklmnopqrstuvwxyz") + [a + b for a in "abcdefghijklmnopqrstuvwxyz" for b in "abcdefghijklmnopqrstuvwxyz"]:
        shards[prefix]
    aliases = {}
    for word, row in sorted(selected.items()):
        translation = normalize(row["translation"])[:1000]
        definition = normalize(row.get("definition", ""))[:2000]
        codes = re.findall(r"(?:^|\n)([a-z]{1,4})[. ]", translation + "\n" + definition)
        pos = list(dict.fromkeys(codes))[:8]
        entry = [translation, row.get("phonetic", "")[:150], pos, row.get("exchange", ""), definition,
                 phrase_index.get(word, []), sorted(examples.get(word, []), key=lambda x: (not bool(re.search(r"(?<![a-z])" + re.escape(word) + r"(?![a-z])", x.lower())), len(x)))[:3], row.get("tag", "").split()]
        shards[shard_key(word)]["entries"][word] = entry
        for item in row.get("exchange", "").split("/"):
            if ":" not in item:
                continue
            code, value = item.split(":", 1)
            if code in ("p", "d", "i", "3", "r", "t", "s"):
                for form in value.split(","):
                    if readable(form) and " " not in form and form != word and form not in selected:
                        aliases.setdefault(form, word)
    for word, lemma in sorted(aliases.items()):
        shards[shard_key(word)]["aliases"][word] = lemma
    dest = ROOT / "src/data/dictionary"
    dest.mkdir(parents=True, exist_ok=True)
    for file in dest.glob("*.json"):
        if re.fullmatch(r"(?:[a-z]{1,2}|_)\.json", file.name):
            file.unlink()
    for letter, shard in sorted(shards.items()):
        (dest / f"{letter}.json").write_text(json.dumps(shard, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    (dest / "ECDICT-LICENSE.txt").write_text(ecdict_license.read_text(), encoding="utf-8")
    (dest / "WORDNET-LICENSE.txt").write_text(wordnet_license, encoding="utf-8")
    metadata = {"ecdict": {"package": "ecdict@0.0.4", "url": "https://registry.npmjs.org/ecdict/-/ecdict-0.0.4.tgz", "csvSha256": digest(csv_path)},
                "wordnet": {"package": "wordnet-db@3.1.14", "url": "https://registry.npmjs.org/wordnet-db/-/wordnet-db-3.1.14.tgz", "tarSha256": digest(wordnet_path)},
                "selection": "all-readable-translated-entries-case-insensitive", "sourceRows": len(rows), "shardPrefixLength": 2,
                "entries": len(selected), "aliases": len(aliases), "withExamples": sum(bool(examples[w]) for w in selected),
                "withPhrases": sum(bool(phrase_index[w]) for w in selected)}
    metadata["tagCounts"] = dict(collections.Counter(tag for row in selected.values() for tag in row.get("tag", "").split()))
    (dest / "metadata.json").write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(metadata, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    generate(*(pathlib.Path(arg) for arg in sys.argv[1:]))
