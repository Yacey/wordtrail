"""WordTrail's optional local Stanza service. Models and reading text stay local."""
import argparse
import hmac
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PROCESSORS = "tokenize,mwt,pos,lemma,depparse,constituency"


def parse_document(pipeline, text):
    document = pipeline(text)
    tokens, sentences = [], []
    utf16 = lambda offset: len(text[:offset].encode("utf-16-le")) // 2
    for sentence in document.sentences:
        offset = len(tokens)
        for token in sentence.tokens:
            cursor = token.start_char
            for word in token.words:
                start, end = word.start_char, word.end_char
                if start is None or end is None:
                    found = text.find(word.text, cursor, token.end_char)
                    if found >= 0:
                        start, end = found, found + len(word.text)
                    else:
                        start, end = token.start_char, token.end_char
                cursor = end
                tokens.append({"text": text[start:end], "lemma": word.lemma, "pos": word.upos,
                               "relation": word.deprel, "head": offset + word.head - 1 if word.head else -1,
                               "start": utf16(start), "end": utf16(end)})
        if sentence.constituency:
            sentences.append({"tree": str(sentence.constituency)})
    return {"provider": "stanza", "text": text, "tokens": tokens, "sentences": sentences,
            "model": "English dependency + constituency"}


def make_handler(pipeline, token=""):
    lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            # Avoid logging reading text, credentials, or query strings.
            return

        def authorized(self):
            origin = self.headers.get("Origin", "")
            if origin and not origin.startswith(("chrome-extension://", "moz-extension://")):
                return False
            return not token or hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token)

        def reply(self, code, data):
            payload = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(code)
            origin = self.headers.get("Origin", "")
            if origin.startswith(("chrome-extension://", "moz-extension://")):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)

        def do_OPTIONS(self):
            origin = self.headers.get("Origin", "")
            if not origin.startswith(("chrome-extension://", "moz-extension://")):
                self.reply(403, {"error": "Origin not allowed"})
                return
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.end_headers()

        def do_GET(self):
            if not self.authorized():
                self.reply(403, {"error": "Access denied"})
            elif self.path == "/health":
                self.reply(200, {"status": "ready", "model": "English dependency + constituency"})
            else:
                self.reply(404, {"error": "Not found"})

        def do_POST(self):
            if not self.authorized():
                self.reply(403, {"error": "Access denied"})
                return
            if self.path != "/analyze":
                self.reply(404, {"error": "Not found"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if size <= 0 or size > 16000:
                    raise ValueError("Invalid request size")
                data = json.loads(self.rfile.read(size))
                text = data.get("text")
                if not isinstance(text, str) or not text.strip() or len(text.encode("utf-16-le")) // 2 > 2000 or len(re.findall(r"[A-Za-z]+(?:['-][A-Za-z]+)*", text)) > 300:
                    raise ValueError("Text must contain 1–2000 characters and at most 300 words")
            except (ValueError, TypeError, AttributeError):
                self.reply(400, {"error": "Invalid sentence; maximum 2000 characters / 300 words"})
                return
            if not lock.acquire(blocking=False):
                self.reply(429, {"error": "Busy; retry after the current sentence"})
                return
            try:
                self.reply(200, parse_document(pipeline, text))
            except Exception:
                self.reply(500, {"error": "Stanza parsing failed"})
            finally:
                lock.release()

    return Handler


def main():
    parser = argparse.ArgumentParser(description="Run the local WordTrail Stanza service")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--models-dir", default=os.environ.get("STANZA_RESOURCES_DIR"))
    parser.add_argument("--download-models", action="store_true")
    args = parser.parse_args()
    import stanza
    from stanza.resources.common import DEFAULT_MODEL_DIR
    model_dir = args.models_dir or DEFAULT_MODEL_DIR
    if args.download_models:
        stanza.download("en", model_dir=model_dir, processors=PROCESSORS)
    print("Loading Stanza English models…", flush=True)
    pipeline = stanza.Pipeline("en", dir=model_dir, processors=PROCESSORS, use_gpu=False,
                               download_method=stanza.DownloadMethod.NONE)
    service = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(pipeline, os.environ.get("WORDTRAIL_STANZA_TOKEN", "")))
    print(f"READY http://127.0.0.1:{args.port}", flush=True)
    try:
        service.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        service.server_close()


if __name__ == "__main__":
    main()
