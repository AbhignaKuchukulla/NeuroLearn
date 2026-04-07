# Summarization and quiz generation: pre-trained model (Hugging Face) + extractive fallback (sumy)
import re
import random

def _ensure_nltk_data():
    try:
        import nltk
        nltk.download("punkt", quiet=True)
        nltk.download("punkt_tab", quiet=True)
        nltk.download("stopwords", quiet=True)
    except Exception:
        pass

# Pre-trained summarization (Hugging Face) — lazy-loaded
_SUMMARIZER_PIPELINE = None
def _get_summarizer_pipeline():
    global _SUMMARIZER_PIPELINE
    if _SUMMARIZER_PIPELINE is not None:
        return _SUMMARIZER_PIPELINE
    try:
        from transformers import pipeline
        # Small CPU-friendly model: abstractive summarization into shorter text
        _SUMMARIZER_PIPELINE = pipeline(
            "summarization",
            model="sshleifer/distilbart-cnn-12-6",
            min_length=30,
            max_length=150,
        )
        return _SUMMARIZER_PIPELINE
    except Exception:
        return None

try:
    from sumy.nlp.tokenizers import Tokenizer
    from sumy.parsers.plaintext import PlaintextParser
    from sumy.summarizers.lsa import LsaSummarizer
    from sumy.nlp.stemmers import Stemmer
    from sumy.utils import get_stop_words
    SUMY_AVAILABLE = True
except ImportError:
    SUMY_AVAILABLE = False

try:
    from pypdf import PdfReader
    PYPDF_AVAILABLE = True
except ImportError:
    PYPDF_AVAILABLE = False

# Optional OCR for scanned PDFs (pytesseract + pdf2image)
try:
    import pytesseract
    PYTESTERACT_AVAILABLE = True
except ImportError:
    PYTESTERACT_AVAILABLE = False
try:
    from pdf2image import convert_from_path
    PDF2IMAGE_AVAILABLE = True
except ImportError:
    PDF2IMAGE_AVAILABLE = False


LANG = "english"
MAX_SENTENCES_PER_PAGE = 2
MIN_SENTENCE_LEN = 40
# Pre-trained model input limit (~1024 tokens); keep under to be safe
HF_MAX_INPUT_CHARS = 3000


CHUNK_MIN_WORDS = 200
CHUNK_MAX_WORDS = 300
CHUNK_SPLIT_THRESHOLD_WORDS = 500


def _word_count(text):
    """Return word count for a string."""
    if not text or not text.strip():
        return 0
    return len(text.strip().split())


def chunk_text_by_words(full_text, min_words=CHUNK_MIN_WORDS, max_words=CHUNK_MAX_WORDS, threshold=CHUNK_SPLIT_THRESHOLD_WORDS):
    """If full_text has more than threshold words, split into chunks of min_words--max_words. Returns list of dicts with 'text' and 'word_count'."""
    full_text = (full_text or "").strip()
    words = full_text.split()
    total = len(words)
    if total <= threshold:
        return [{"text": full_text, "word_count": total}] if full_text else []
    chunks = []
    start = 0
    while start < total:
        # aim for max_words, but allow min_words at the end
        end = min(start + max_words, total)
        if end < total and end - start > min_words:
            # try to break at sentence boundary
            segment = " ".join(words[start:end])
            last_period = max(segment.rfind(". "), segment.rfind("! "), segment.rfind("? "))
            if last_period > len(segment) // 2:
                segment = segment[: last_period + 1]
                end = start + len(segment.split())
        chunk_words = words[start:end]
        chunk_text = " ".join(chunk_words)
        chunks.append({"text": chunk_text, "word_count": len(chunk_words)})
        start = end
    return chunks


def extract_text_per_page(file_path):
    """Extract text per page (PDF) or per stanza (TXT). PDF: one string per page. TXT: split by blank lines into stanzas."""
    if not file_path:
        return []
    file_path = str(file_path)
    if file_path.lower().endswith(".txt"):
        try:
            with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                full = f.read()
            if not full.strip():
                return []
            # TXT: split by blank lines into stanzas (one block if no blank lines).
            blocks = re.split(r"\n\s*\n", full)
            paragraphs = [b.strip() for b in blocks if b.strip()]
            if not paragraphs:
                paragraphs = [full.strip()]
            return paragraphs
        except Exception:
            return []
    if not PYPDF_AVAILABLE:
        return []
    try:
        reader = PdfReader(file_path)
        pages = []
        for i in range(len(reader.pages)):
            page = reader.pages[i]
            text = (page.extract_text() or "").strip()
            pages.append(text)
        # If text extraction yielded little (scanned/image PDF), try OCR
        total_chars = sum(len(p) for p in pages)
        if PYTESTERACT_AVAILABLE and PDF2IMAGE_AVAILABLE and total_chars < 100:
            try:
                images = convert_from_path(file_path, dpi=150)
                ocr_pages = []
                for img in images:
                    txt = pytesseract.image_to_string(img, lang="eng")
                    ocr_pages.append((txt or "").strip())
                if any(ocr_pages):
                    pages = ocr_pages
            except Exception:
                pass
        return [p.strip() for p in pages]
    except Exception:
        return []


def extract_and_chunk_for_learning(file_path, chunk_size_words=None):
    """Extract all text from file, then if total > 500 words split into chunks. chunk_size_words overrides default (250); min = chunk_size - 100."""
    page_texts = extract_text_per_page(file_path)
    if not page_texts:
        return []
    full_text = "\n\n".join(p for p in page_texts if (p or "").strip())
    if chunk_size_words is not None and chunk_size_words > 50:
        min_w = max(100, chunk_size_words - 100)
        max_w = min(400, chunk_size_words + 50)
        return chunk_text_by_words(full_text, min_words=min_w, max_words=max_w)
    return chunk_text_by_words(full_text)


# Re-chunk: smaller sub-chunks (~100-150 words)
SUBCHUNK_MIN_WORDS = 100
SUBCHUNK_MAX_WORDS = 150


def subchunk_text(chunk_text, min_words=SUBCHUNK_MIN_WORDS, max_words=SUBCHUNK_MAX_WORDS):
    """Split a chunk into smaller sub-chunks of ~100-150 words. Returns list of dicts with 'text' and 'word_count'."""
    return chunk_text_by_words(
        (chunk_text or "").strip(),
        min_words=min_words,
        max_words=max_words,
        threshold=0,
    )


def summarize_text(text, max_sentences=MAX_SENTENCES_PER_PAGE, bullet_points=False):
    """Summarize into shorter text. If bullet_points=True, return as bullet list (• item per line)."""
    if not text:
        return "No summary available."
    text = text.strip()
    if not text:
        return "No summary available."

    raw = None
    # 1) Pre-trained model: abstractive summarization (shorter output)
    pipe = _get_summarizer_pipeline()
    if pipe and len(text) >= 100:
        try:
            inp = text[:HF_MAX_INPUT_CHARS].strip()
            if len(inp) >= 50:
                out = pipe(inp, max_length=150, min_length=30, do_sample=False)
                if out and isinstance(out, list) and out[0].get("summary_text"):
                    raw = out[0]["summary_text"].strip()
        except Exception:
            pass

    if raw is None:
        # 2) Extractive: sumy LSA
        _ensure_nltk_data()
        if SUMY_AVAILABLE and len(text) >= MIN_SENTENCE_LEN:
            try:
                parser = PlaintextParser.from_string(text, Tokenizer(LANG))
                stemmer = Stemmer(LANG)
                summarizer = LsaSummarizer(stemmer)
                summarizer.stop_words = get_stop_words(LANG)
                sentences = summarizer(parser.document, max_sentences)
                if sentences:
                    raw = " ".join(str(s) for s in sentences).strip()
            except Exception:
                pass

    if raw is None:
        sentences = _sentences_from_text(text)
        raw = " ".join(sentences[:2]).strip() if sentences else text[:400].strip() + ("..." if len(text) > 400 else "")

    if bullet_points and raw:
        sentences = _sentences_from_text(raw)
        if sentences:
            return "\n".join("• " + s.strip() for s in sentences if s.strip())
        return "• " + raw.replace(". ", ".\n• ").strip()
    return raw


def generate_summaries_per_page(file_path, bullet_points=True):
    """Return list of dicts: [{"page_number": 1, "summary_text": "..."}, ...]. If bullet_points=True, summaries are bullet lists."""
    pages = extract_text_per_page(file_path)
    result = []
    for i, page_text in enumerate(pages):
        page_num = i + 1
        summary = summarize_text(page_text, max_sentences=MAX_SENTENCES_PER_PAGE, bullet_points=bullet_points)
        result.append({"page_number": page_num, "summary_text": summary or "(No content)"})
    if not result:
        result = [{"page_number": 1, "summary_text": "No text could be extracted from this file."}]
    return result


def _sentences_from_text(text):
    """Split text into sentences (simple)."""
    if not text:
        return []
    text = re.sub(r"\s+", " ", text.strip())
    parts = re.split(r"(?<=[.!?])\s+", text)
    return [p.strip() for p in parts if len(p.strip()) > 20]


def _is_content_word(w):
    """Keep only real content words: letters only, reasonable length, no numbers/gibberish."""
    if not w or len(w) < 3 or len(w) > 25:
        return False
    clean = re.sub(r"[^\w\-]", "", w)
    if len(clean) < 3:
        return False
    # Must be mostly letters (allow hyphen for compound words)
    letters = sum(1 for c in clean if c.isalpha())
    return letters >= len(clean) * 0.8 and not clean.isdigit()


def _extract_content_words(text):
    """Return list of unique, content-related words from text (for options pool)."""
    if not text:
        return []
    words = re.findall(r"[a-zA-Z][a-zA-Z\-]{2,24}", text)
    return list(dict.fromkeys(w for w in words if _is_content_word(w)))


def _make_mcq_from_sentence(sentence, all_words_from_summaries=None):
    """Create one MCQ: pick a word as blank, use only real words from content as options."""
    raw_words = sentence.replace(".", "").replace("?", "").split()
    words = [w.strip(",:;\"'") for w in raw_words]
    if len(words) < 5:
        return None
    # Pick only meaningful content words as the blank
    candidates = [(i, w) for i, w in enumerate(words) if _is_content_word(w) and len(w) >= 4]
    if not candidates:
        return None
    idx, correct = random.choice(candidates)
    words_copy = list(raw_words)
    words_copy[idx] = "______"
    question = " ".join(words_copy) + "."
    # Distractors: same sentence first (content words only), then from full summary pool
    same_sentence_words = [w for i, w in enumerate(words) if i != idx and _is_content_word(w)]
    pool = [w for w in same_sentence_words if w != correct and w.lower() != correct.lower()]
    pool = list(dict.fromkeys(pool))
    if all_words_from_summaries:
        length_ok = [w for w in all_words_from_summaries
                     if 3 <= len(w) <= len(correct) + 4 and w != correct
                     and w.lower() != correct.lower()]
        pool = list(dict.fromkeys(pool + random.sample(length_ok, min(25, len(length_ok)))))
    # Prefer same-sentence words as distractors so options stay context-related
    distractors = [w for w in same_sentence_words if w != correct and w.lower() != correct.lower()][:4]
    for w in random.sample(pool, min(15, len(pool))):
        if w != correct and w.lower() != correct.lower() and w not in distractors:
            distractors.append(w)
            if len(distractors) >= 3:
                break
    options = [correct] + distractors[:3]
    options = list(dict.fromkeys(options))[:4]
    if len(options) < 2:
        return None
    random.shuffle(options)
    return {
        "question_type": "mcq",
        "question_text": question,
        "options": options[:4],
        "correct_answer": correct,
    }


def _make_tf_from_sentence(sentence):
    """Create one True/False: randomly correct answer True or False; when False, use negated statement."""
    s = sentence.strip().rstrip(".")
    if len(s) < 15:
        return None
    correct_is_true = random.choice([True, False])
    if correct_is_true:
        question_text = s + "."
        correct_answer = "True"
    else:
        # Show a false statement so "False" is correct: "It is false that ..."
        s_lower = s[0].lower() + s[1:] if len(s) > 1 else s.lower()
        question_text = "It is false that " + s_lower + "."
        correct_answer = "False"
    return {
        "question_type": "tf",
        "question_text": question_text,
        "options": ["True", "False"],
        "correct_answer": correct_answer,
    }


def generate_quiz_from_summaries(summaries_list, num_mcq=5, num_tf=5):
    """Generate MCQ and True/False questions from list of summary texts.
    summaries_list: list of {"page_number": int, "summary_text": str}
    Returns list of dicts with question_type, question_text, options_json, correct_answer, page_number.
    """
    all_sentences = []
    all_summary_text = " ".join(s.get("summary_text", "") for s in summaries_list)
    all_words_from_summaries = _extract_content_words(all_summary_text)
    for s in summaries_list:
        page_num = s.get("page_number", 0)
        text = s.get("summary_text", "")
        for sent in _sentences_from_text(text):
            all_sentences.append((page_num, sent))
    random.shuffle(all_sentences)
    mcq_sentences = [s for _, s in all_sentences if len(s.split()) >= 5][:num_mcq * 3]
    tf_sentences = [s for _, s in all_sentences if len(s) >= 15][:num_tf * 3]
    questions = []
    for sent in mcq_sentences:
        if len([q for q in questions if q["question_type"] == "mcq"]) >= num_mcq:
            break
        q = _make_mcq_from_sentence(sent, all_words_from_summaries=all_words_from_summaries)
        if q:
            page_num = next((p for p, s in all_sentences if s == sent), None)
            questions.append({
                "question_type": "mcq",
                "question_text": q["question_text"],
                "options_json": q["options"],
                "correct_answer": q["correct_answer"],
                "page_number": page_num,
            })
    for sent in tf_sentences:
        if len([q for q in questions if q["question_type"] == "tf"]) >= num_tf:
            break
        q = _make_tf_from_sentence(sent)
        if q:
            page_num = next((p for p, s in all_sentences if s == sent), None)
            questions.append({
                "question_type": "tf",
                "question_text": q["question_text"],
                "options_json": q["options"],
                "correct_answer": q["correct_answer"],
                "page_number": page_num,
            })
    return questions[: num_mcq + num_tf]
