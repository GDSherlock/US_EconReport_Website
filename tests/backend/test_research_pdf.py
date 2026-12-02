import io
import unittest
from pypdf import PdfWriter
from backend.research_pdf import extract_pdf, MAX_PAGES


class ResearchPDFTest(unittest.TestCase):
    def encoded(self, writer):
        out = io.BytesIO()
        writer.write(out)
        return out.getvalue()

    def test_blank_and_encrypted_are_not_empty_successes(self):
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        with self.assertRaisesRegex(ValueError, "insufficient_text"):
            extract_pdf(self.encoded(writer))
        writer.encrypt("synthetic-test-only")
        with self.assertRaisesRegex(ValueError, "encrypted_pdf"):
            extract_pdf(self.encoded(writer))

    def test_page_and_byte_limits(self):
        writer = PdfWriter()
        for _ in range(MAX_PAGES + 1):
            writer.add_blank_page(width=100, height=100)
        with self.assertRaisesRegex(ValueError, "pdf_page_limit"):
            extract_pdf(self.encoded(writer))
        with self.assertRaisesRegex(ValueError, "source_too_large"):
            extract_pdf(b"%PDF-" + b" " * (2 * 1024 * 1024))
