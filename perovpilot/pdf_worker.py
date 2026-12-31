"""Extract local text in a short-lived process. Receives PDF bytes on stdin."""
import io
import json
import sys


def extract(data):
    from pypdf import PdfReader, apply_configuration

    cap = 16 * 1024 * 1024
    with apply_configuration(
        maximum_declared_stream_length=cap, array_based_stream_maximum_output_length=cap,
        zlib_maximum_output_length=cap, lzw_maximum_output_length=cap,
        run_length_maximum_output_length=cap, stream_decoding_work_maximum_length=4*cap,
        xform_maximum_invocations_per_extraction=500,
    ):
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            return {"error": "Encrypted PDFs are unsupported. Use a readable copy."}
        if len(reader.pages) > 100:
            return {"error": "Upload a PDF of at most 100 pages."}
        pages = []
        total = 0
        for page in reader.pages:
            text = (page.extract_text() or "").strip()
            total += len(text)
            if total > 500_000:
                return {"error": "Text exceeds 500,000 characters. Split the document first."}
            pages.append(text.encode("utf-8", errors="replace").decode())
        if not any(pages):
            return {"error": "No selectable text. Run OCR locally before importing scanned pages."}
        return {"pages": pages}


if __name__ == "__main__":
    if sys.platform.startswith("linux"):
        import resource

        for kind, limit in ((resource.RLIMIT_AS, 512 * 1024 * 1024), (resource.RLIMIT_CPU, 12)):
            _, hard = resource.getrlimit(kind)
            resource.setrlimit(kind, (limit if hard == resource.RLIM_INFINITY else min(limit, hard), hard))
    try:
        output = extract(sys.stdin.buffer.read())
    except Exception:
        output = {"error": "Unreadable PDF or document exceeds the extraction limits."}
    print(json.dumps(output, ensure_ascii=True))
