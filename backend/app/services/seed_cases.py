from typing import Any, Dict, List
from sqlalchemy.orm import Session
from .ocds_importer import ingest_cais_eop_ocds_payload


SAMPLE_CAIS_EOP_OCDS_RELEASES: List[Dict[str, Any]] = [
    {
        "ocid": "ocds-bg-eop-2026-004192",
        "date": "2026-11-18",
        "parties": [
            {"id": "BG-MUN-BLG", "name": "Община Благоевград", "roles": ["buyer"], "address": {"locality": "гр. Благоевград", "region": "BG413"}},
            {"id": "204819211", "name": "ПИРИН АСФАЛТ БИЛД ЕООД", "roles": ["supplier"], "identifier": {"id": "204819211"}, "address": {"locality": "гр. Благоевград"}},
        ],
        "tender": {
            "title": "Основен ремонт и преасфалтиране на общински път BLG1042 с дължина 1,8 км",
            "description": "Изпълнение на СМР за рехабилитация и полагане на нов асфалтобетон на участък с обща дължина 1,8 км, включително банкети и отводнителни окопи.",
            "classification": {"id": "45233142"},
            "procurementMethod": "open",
            "value": {"amount": 2590000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-10-20", "endDate": "2026-11-01"},
            "documents": [{"url": "https://app.eop.bg/today/594192"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 1}]},
        "awards": [
            {
                "id": "aw-1",
                "value": {"amount": 2587400.0, "currency": "EUR"},
                "suppliers": [{"id": "204819211", "name": "ПИРИН АСФАЛТ БИЛД ЕООД", "identifier": {"id": "204819211"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-004198",
        "date": "2026-12-03",
        "parties": [
            {"id": "BG-MUN-BLG", "name": "Община Благоевград", "roles": ["buyer"], "address": {"locality": "гр. Благоевград", "region": "BG413"}},
            {"id": "204819211", "name": "ПИРИН АСФАЛТ БИЛД ЕООД", "roles": ["supplier"], "identifier": {"id": "204819211"}, "address": {"locality": "гр. Благоевград"}},
        ],
        "tender": {
            "title": "Текущ ремонт и поддръжка на улична мрежа и изкърпване на територията на Община Благоевград",
            "description": "Рамково изпълнение на текущ ремонт и поддръжка, аварийно изкърпване на дупки и компрометирани участъци по заявка на възложителя.",
            "classification": {"id": "45233141"},
            "procurementMethod": "open",
            "value": {"amount": 1450000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-11-10", "endDate": "2026-11-24"},
            "documents": [{"url": "https://app.eop.bg/today/604198"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 1}]},
        "awards": [
            {
                "id": "aw-2",
                "value": {"amount": 1448900.0, "currency": "EUR"},
                "suppliers": [{"id": "204819211", "name": "ПИРИН АСФАЛТ БИЛД ЕООД", "identifier": {"id": "204819211"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-005110",
        "date": "2026-12-10",
        "parties": [
            {"id": "BG-API", "name": "Агенция „Пътна инфраструктура“ (АПИ)", "roles": ["buyer"], "address": {"locality": "гр. София", "region": "BG411"}},
            {"id": "130982144", "name": "ДУНАВ ИНФРАСТРУКТУРА АД", "roles": ["supplier"], "identifier": {"id": "130982144"}, "address": {"locality": "гр. София"}},
        ],
        "tender": {
            "title": "Аварийно укрепване на свлачище и ремонт на републикански път II-11 край Видин с дължина 0,9 км",
            "description": "Неотложни аварийно-възстановителни СМР по укрепване и преасфалтиране на 0,9 км участък от път II-11 в област Видин по реда на чл. 79, ал. 1, т. 4 от ЗОП.",
            "classification": {"id": "45233120"},
            "procurementMethod": "direct",
            "value": {"amount": 3100000.0, "currency": "EUR"},
            "documents": [{"url": "https://app.eop.bg/today/615110"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 1}]},
        "awards": [
            {
                "id": "aw-3",
                "value": {"amount": 3095000.0, "currency": "EUR"},
                "suppliers": [{"id": "130982144", "name": "ДУНАВ ИНФРАСТРУКТУРА АД", "identifier": {"id": "130982144"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-005440",
        "date": "2026-12-05",
        "parties": [
            {"id": "BG-VIK-VR", "name": "Водоснабдяване и канализация ООД - Враца", "roles": ["buyer"], "address": {"locality": "гр. Враца", "region": "BG313"}},
            {"id": "206114982", "name": "ХИДРОСТРОЙ СЕВЕР ООД", "roles": ["supplier"], "identifier": {"id": "206114982"}, "address": {"locality": "гр. София"}},
        ],
        "tender": {
            "title": "Подмяна на довеждащ водопровод за питейна вода в гр. Враца с дължина 1200 л.м.",
            "description": "Изкопни работи, доставка и монтаж на PEHD тръби Ф315 с обща дължина 1200 л.м. и възстановяване на настилки.",
            "classification": {"id": "45231300"},
            "procurementMethod": "open",
            "value": {"amount": 1680000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-11-01", "endDate": "2026-11-15"},
            "documents": [{"url": "https://app.eop.bg/today/615440"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 1}]},
        "awards": [
            {
                "id": "aw-4",
                "value": {"amount": 1674500.0, "currency": "EUR"},
                "suppliers": [{"id": "206114982", "name": "ХИДРОСТРОЙ СЕВЕР ООД", "identifier": {"id": "206114982"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-005812",
        "date": "2026-12-14",
        "parties": [
            {"id": "BG-MUN-VT", "name": "Община Велико Търново", "roles": ["buyer"], "address": {"locality": "гр. Велико Търново", "region": "BG321"}},
            {"id": "104552910", "name": "ТЪРНОВО БИЛД КОНСОРЦИУМ ДЗЗД", "roles": ["supplier"], "identifier": {"id": "104552910"}, "address": {"locality": "гр. Велико Търново"}},
        ],
        "tender": {
            "title": "Енергийна ефективност и основен ремонт на СУ „Вела Благоева“, гр. Велико Търново (РЗП 4200 кв.м)",
            "description": "Топлоизолация на фасади и покрив, подмяна на дограма, ОВК инсталация и LED осветление на учебен корпус с РЗП 4200 кв.м.",
            "classification": {"id": "45453000"},
            "procurementMethod": "open",
            "value": {"amount": 1520000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-10-05", "endDate": "2026-11-12"},
            "documents": [{"url": "https://app.eop.bg/today/615812"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 5}]},
        "awards": [
            {
                "id": "aw-5",
                "value": {"amount": 1295000.0, "currency": "EUR"},
                "suppliers": [{"id": "104552910", "name": "ТЪРНОВО БИЛД КОНСОРЦИУМ ДЗЗД", "identifier": {"id": "104552910"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-006020",
        "date": "2026-12-19",
        "parties": [
            {"id": "BG-PROV-VAR", "name": "Областна администрация Варна", "roles": ["buyer"], "address": {"locality": "гр. Варна", "region": "BG331"}},
            {"id": "205991023", "name": "ЧЕРНОМОРСКИ ПРОЕКТИ ЕООД", "roles": ["supplier"], "identifier": {"id": "205991023"}, "address": {"locality": "гр. Варна"}},
        ],
        "tender": {
            "title": "Благоустрояване и ремонт на крайбрежни пешеходни алеи и подходи в област Варна (1800 кв.м)",
            "description": "Подмяна на настилки, бордюри, паркова мебел и отводняване на пешеходна зона с площ 1800 кв.м.",
            "classification": {"id": "45112710"},
            "procurementMethod": "open",
            "value": {"amount": 1120000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-11-28", "endDate": "2026-12-11"},
            "documents": [{"url": "https://app.eop.bg/today/616020"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 1}]},
        "awards": [
            {
                "id": "aw-6",
                "value": {"amount": 1118500.0, "currency": "EUR"},
                "suppliers": [{"id": "205991023", "name": "ЧЕРНОМОРСКИ ПРОЕКТИ ЕООД", "identifier": {"id": "205991023"}}],
            }
        ],
    },
    {
        "ocid": "ocds-bg-eop-2026-006150",
        "date": "2026-12-21",
        "parties": [
            {"id": "BG-MUN-BUR", "name": "Община Бургас", "roles": ["buyer"], "address": {"locality": "гр. Бургас", "region": "BG341"}},
            {"id": "102847122", "name": "ЮГ ИНЖЕНЕРИНГ ГРУП АД", "roles": ["supplier"], "identifier": {"id": "102847122"}, "address": {"locality": "гр. Бургас"}},
        ],
        "tender": {
            "title": "Реконструкция на квартални улици и велоалеи в ж.к. Меден Рудник, гр. Бургас с дължина 4,5 км",
            "description": "Цялостно преасфалтиране, нови тротоари, LED улично осветление и отводняване на 4,5 км улична мрежа.",
            "classification": {"id": "45233140"},
            "procurementMethod": "open",
            "value": {"amount": 1650000.0, "currency": "EUR"},
            "tenderPeriod": {"startDate": "2026-10-15", "endDate": "2026-11-25"},
            "documents": [{"url": "https://app.eop.bg/today/616150"}],
        },
        "bids": {"statistics": [{"measure": "bids", "value": 4}]},
        "awards": [
            {
                "id": "aw-7",
                "value": {"amount": 1412000.0, "currency": "EUR"},
                "suppliers": [{"id": "102847122", "name": "ЮГ ИНЖЕНЕРИНГ ГРУП АД", "identifier": {"id": "102847122"}}],
            }
        ],
    },
]


def seed_sample_ocds_cases(db: Session) -> Dict[str, int]:
    return ingest_cais_eop_ocds_payload(db, {"releases": SAMPLE_CAIS_EOP_OCDS_RELEASES})
