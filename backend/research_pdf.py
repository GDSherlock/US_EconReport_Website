"""Read PDF bytes from stdin; emit bounded text only. No network or file access."""
import io
import json
import logging
import sys

VERSION = "6.19.0"
MAX_BYTES = 2 * 1024 * 1024
MAX_PAGES = 200


def extract_pdf(data):
    import pypdf
    if pypdf.__version__ != VERSION:
        raise ValueError("pdf_parser_unavailable")
    if len(data) > MAX_BYTES:
        raise ValueError("source_too_large")
    if not data.startswith(b"%PDF-"):
        raise ValueError("invalid_pdf")
    reader = pypdf.PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted:
        raise ValueError("encrypted_pdf")
    if len(reader.pages) > MAX_PAGES:
        raise ValueError("pdf_page_limit")
    pages = []
    total = 0
    for number, page in enumerate(reader.pages, 1):
        text = " ".join((page.extract_text() or "").split())
        total += len(text.encode("utf-8"))
        if total > MAX_BYTES:
            raise ValueError("pdf_text_limit")
        pages.append({"page": number, "text": text})
    if len(" ".join(p["text"] for p in pages).strip()) < 40:
        raise ValueError("insufficient_text")
    return {"parserVersion": VERSION, "pages": pages}


def main():
    logging.disable(logging.CRITICAL)
    try:
        # OS limits supplement the caller's process timeout and output limit.
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (15, 15))
        resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
    except (ImportError, OSError, ValueError):
        pass
    try:
        result = extract_pdf(sys.stdin.buffer.read(MAX_BYTES + 1))
    except ImportError:
        result = {"error": "pdf_parser_unavailable"}
    except Exception as exc:
        allowed = {"pdf_parser_unavailable", "source_too_large", "invalid_pdf", "encrypted_pdf", "pdf_page_limit", "pdf_text_limit", "insufficient_text"}
        result = {"error": str(exc) if str(exc) in allowed else "invalid_pdf"}
    sys.stdout.write(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
