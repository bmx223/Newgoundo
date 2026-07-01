from pathlib import Path
from PIL import Image
import numpy as np

from app.checks import analyze_document, validate_nina_card, verify_document_consistency


def test_analyze_document_returns_blur_and_text_for_clear_image(tmp_path: Path) -> None:
    img = Image.fromarray(np.zeros((100, 100, 3), dtype=np.uint8), mode='RGB')
    img.save(tmp_path / 'clear.png')
    content = (tmp_path / 'clear.png').read_bytes()

    result = analyze_document('identite', content)

    assert result['blur_score'] is not None
    assert result['text'] == ''


def test_analyze_document_handles_pdf_bytes() -> None:
    content = b'%PDF-1.4\n% test'
    result = analyze_document('identite', content)
    assert result['is_pdf'] is True
    assert result['blur_score'] is None


def test_validate_nina_card_detects_valid_type_and_expiry() -> None:
    text = "REPUBLIQUE DU MALI\nNINA\nNOM: TRAORE\nPRENOMS: DIOSA\nDATE D'EXPIRATION: 31/12/2030"
    result = validate_nina_card(text)

    assert result['is_valid_type'] is True
    assert result['is_expired'] is False
    assert result['extracted_data']['nom'] == 'TRAORE'
    assert result['extracted_data']['prenom'] == 'DIOSA'


def test_validate_nina_card_marks_expired_documents() -> None:
    text = "REPUBLIQUE DU MALI\nNUMERO D'IDENTIFICATION NATIONAL\nNOM: DIAKITE\nPRENOMS: ALPHA\nDATE D'EXPIRATION: 01/01/2020"
    result = validate_nina_card(text)

    assert result['is_valid_type'] is True
    assert result['is_expired'] is True


def test_verify_document_consistency_accepts_mild_name_variations() -> None:
    nina_data = {"nom": "TRAORÉ", "prenom": "Moussa"}
    result = verify_document_consistency(nina_data, "Moussa Traore")

    assert result['is_consistent'] is True
    assert result['similarity_score'] >= 80
